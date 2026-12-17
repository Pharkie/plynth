"""Read the X1 Carbon camera over verified TLS and relay it as multipart JPEG."""

import base64
from contextlib import suppress
import hashlib
import re
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import time

import x1


START_CODE = b"\x00\x00\x00\x01"
RTSP_LINE_LIMIT = 16_384
RTSP_BODY_LIMIT = 65_536


class CameraError(Exception):
    pass


class Camera:
    def __init__(self, host, sock, reader, code):
        self.url = f"rtsps://{host}:322/streaming/live/1"
        self.sock = sock
        self.reader = reader
        self.code = code
        self.sequence = 0
        self.challenge = ""
        self.session = ""
        self.keepalive_interval = 20

    def authorization(self, method, uri):
        scheme, _, parameters = self.challenge.partition(" ")
        if scheme.lower() == "basic":
            return "Basic " + base64.b64encode(f"bblp:{self.code}".encode()).decode()
        fields = {name.lower(): quoted or token for name, quoted, token in
                  re.findall(r'(\w+)\s*=\s*(?:"([^"]*)"|([^,\s]+))', parameters)}
        if (scheme.lower() != "digest" or not {"realm", "nonce"} <= fields.keys()
                or fields.get("algorithm", "MD5").upper() != "MD5"):
            raise CameraError("Unsupported printer camera authentication")
        realm, nonce = fields["realm"], fields["nonce"]
        identity = hashlib.md5(f"bblp:{realm}:{self.code}".encode()).hexdigest()
        resource = hashlib.md5(f"{method}:{uri}".encode()).hexdigest()
        digest = f"{identity}:{nonce}:{resource}"
        extra = ""
        if "qop" in fields:
            if "auth" not in fields["qop"].replace(" ", "").split(","):
                raise CameraError("Unsupported printer camera authentication")
            count, client_nonce = f"{self.sequence:08x}", secrets.token_hex(10)
            digest = f"{identity}:{nonce}:{count}:{client_nonce}:auth:{resource}"
            extra = f', qop=auth, nc={count}, cnonce="{client_nonce}"'
        digest = hashlib.md5(digest.encode()).hexdigest()
        return (f'Digest username="bblp", realm="{realm}", nonce="{nonce}", '
                f'uri="{uri}", response="{digest}"{extra}')

    def send(self, method, uri, *headers):
        self.sequence += 1
        lines = [f"{method} {uri} RTSP/1.0", f"CSeq: {self.sequence}", "User-Agent: Plynth", *headers]
        if self.session:
            lines.append(f"Session: {self.session}")
        if self.challenge:
            lines.append(f"Authorization: {self.authorization(method, uri)}")
        self.sock.sendall(("\r\n".join(lines) + "\r\n\r\n").encode())

    def response(self, prefix=b""):
        # The X1 can send interleaved RTCP before even the PLAY response.
        prefix = prefix or self.reader.read(1)
        while prefix == b"$":
            header = self.reader.read(3)
            self.reader.read(int.from_bytes(header[1:], "big"))
            prefix = self.reader.read(1)
        status = (prefix + self.read_line()).split(maxsplit=2)
        if len(status) < 2 or status[0] != b"RTSP/1.0" or not status[1].isdigit():
            raise CameraError("Invalid response from printer camera")
        headers = {}
        for _ in range(64):
            line = self.read_line().rstrip(b"\r\n")
            if not line:
                break
            name, sep, value = line.partition(b":")
            if not sep:
                raise CameraError("Invalid response from printer camera")
            headers[name.decode().lower()] = value.decode().strip()
        else:
            raise CameraError("Invalid response from printer camera")
        size = int(headers.get("content-length", "0"))
        if not 0 <= size <= RTSP_BODY_LIMIT:
            raise CameraError("Invalid response from printer camera")
        body = self.reader.read(size)
        if len(body) != size:
            raise CameraError("Printer camera disconnected")
        return int(status[1]), headers, body

    def read_line(self):
        line = self.reader.readline(RTSP_LINE_LIMIT)
        if not line.endswith(b"\n"):
            raise CameraError("Incomplete response from printer camera")
        return line

    def request(self, method, uri, *headers):
        self.send(method, uri, *headers)
        status, response_headers, body = self.response()
        if status == 401 and not self.challenge and response_headers.get("www-authenticate"):
            self.challenge = response_headers["www-authenticate"]
            self.send(method, uri, *headers)
            status, response_headers, body = self.response()
        if status != 200:
            raise CameraError(f"Printer camera rejected {method} (RTSP {status})")
        if "session" in response_headers:
            session, _, parameters = response_headers["session"].partition(";")
            self.session = session
            timeout = re.search(r"\btimeout\s*=\s*(\d+)", parameters, re.I)
            if timeout and int(timeout[1]) > 0:
                self.keepalive_interval = min(20, int(timeout[1]) / 2)
        return body

    def play(self):
        description = self.request("DESCRIBE", self.url, "Accept: application/sdp")
        self.request("SETUP", self.url + "/track1", "Transport: RTP/AVP/TCP;unicast;interleaved=0-1")
        self.request("PLAY", self.url, "Range: npt=0.000-")
        params = re.search(rb"sprop-parameter-sets=([^;\s]+)", description)
        if params:
            return b"".join(START_CODE + base64.b64decode(param, validate=True) for param in params[1].split(b","))
        return b""

    def packets(self):
        keepalive = time.monotonic() + self.keepalive_interval
        while True:
            if time.monotonic() >= keepalive:
                self.send("OPTIONS", self.url)
                keepalive = time.monotonic() + self.keepalive_interval
            first = self.reader.read(1)
            if not first:
                return
            if first != b"$":
                # Keepalive replies can arrive between any two interleaved packets.
                self.response(first)
                continue
            header = self.reader.read(3)
            if len(header) != 3:
                break
            size = int.from_bytes(header[1:], "big")
            packet = self.reader.read(size)
            if len(packet) != size:
                break
            if header[0] == 0:
                yield packet
        raise CameraError("Printer camera disconnected")


def h264_packets(packets):
    """Unpack H.264 RTP single NAL units, STAP-A aggregates and FU-A fragments."""
    fragment = bytearray()
    next_sequence = None
    for packet in packets:
        if len(packet) < 13 or packet[0] >> 6 != 2:
            continue
        start = 12 + (packet[0] & 15) * 4
        if packet[0] & 16:
            if len(packet) < start + 4:
                continue
            start += 4 + 4 * int.from_bytes(packet[start + 2:start + 4], "big")
        end = len(packet)
        if packet[0] & 32:
            end -= packet[-1]
        if start >= end:
            continue
        payload = packet[start:end]
        nal_type = payload[0] & 31
        frame_end = bool(packet[1] & 128)
        if nal_type == 28 and len(payload) > 2:
            sequence = int.from_bytes(packet[2:4], "big")
            if payload[1] & 128:
                fragment = bytearray(START_CODE)
                fragment.append((payload[0] & 224) | (payload[1] & 31))
            elif not fragment or sequence != next_sequence:
                fragment.clear()
                continue
            fragment.extend(payload[2:])
            next_sequence = (sequence + 1) & 0xffff
            if payload[1] & 64:
                yield fragment, frame_end
                fragment = bytearray()
        else:
            fragment.clear()
            if nal_type == 24:
                units = bytearray()
                start = 1
                while start + 2 < len(payload):
                    end = start + 2 + int.from_bytes(payload[start:start + 2], "big")
                    if start + 2 == end or end > len(payload):
                        break
                    units.extend(START_CODE + payload[start + 2:end])
                    start = end
                if start == len(payload) and units:
                    yield units, frame_end
            elif 1 <= nal_type <= 23:
                yield START_CODE + payload, frame_end


def relay(ffmpeg, camera, params):
    process = subprocess.Popen([
        ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error",
        "-probesize", "32768", "-fpsprobesize", "0", "-threads", "1", "-f", "h264", "-i", "pipe:0",
        "-an", "-vf", "fps=4,scale=768:-2", "-c:v", "mjpeg", "-q:v", "4", "-threads", "1",
        "-flush_packets", "1", "-f", "mpjpeg", "-boundary_tag", "frame", "pipe:1",
    ], stdin=subprocess.PIPE, stderr=subprocess.DEVNULL)
    try:
        process.stdin.write(params)
        for data, frame_end in h264_packets(camera.packets()):
            if process.poll() is not None:
                raise CameraError("Printer camera encoder stopped")
            process.stdin.write(data)
            if frame_end:
                process.stdin.flush()
        raise CameraError("Printer camera disconnected")
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=1)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        with suppress(BrokenPipeError):
            process.stdin.close()


def stop(_signal, _frame):
    raise SystemExit(0)


def main():
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise CameraError("Install ffmpeg to view the printer camera")
    host, serial, context, code = x1.connection()
    with socket.create_connection((host, 322), timeout=8) as raw:
        with context.wrap_socket(raw, server_hostname=serial) as sock, sock.makefile("rb") as reader:
            camera = Camera(host, sock, reader, code)
            relay(ffmpeg, camera, camera.play())


if __name__ == "__main__":
    try:
        main()
    except BrokenPipeError:
        pass
    except CameraError as exc:
        sys.exit(str(exc))
    except Exception as exc:
        sys.exit(f"Printer camera unavailable ({type(exc).__name__})")
