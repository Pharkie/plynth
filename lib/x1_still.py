"""Capture one fresh camera JPEG without leaving the live relay running."""

from contextlib import contextmanager
import os
from pathlib import Path
import re
import selectors
import shutil
import subprocess
import sys
from time import monotonic


LIB = Path(__file__).resolve().parent
MAX_HEADER = 1024
MAX_IMAGE = 4 * 1024 * 1024
BOUNDARY = b"--frame\r\n"
TIMEOUT = 11  # Reserve one second of the twelve-second budget for cleanup.


class StillError(RuntimeError):
    pass


def remaining(deadline):
    seconds = deadline - monotonic()
    if seconds <= 0:
        raise StillError("Printer camera capture timed out")
    return seconds


@contextmanager
def isolated_process(command, **options):
    process = subprocess.Popen(command, cwd=LIB, start_new_session=True,
                               stderr=subprocess.DEVNULL, **options)
    try:
        yield process
    finally:
        # SIGTERM lets the camera relay close and reap its own encoder.
        process.terminate()
        try:
            process.wait(timeout=1)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
        if process.stdout is not None:
            process.stdout.close()
        if process.stdin is not None:
            process.stdin.close()


def read_frame(stream, deadline):
    """Read only the first complete ffmpeg multipart part, including its boundary."""
    buffer = bytearray()
    with selectors.DefaultSelector() as selector:
        selector.register(stream, selectors.EVENT_READ)

        def read(count):
            if not selector.select(remaining(deadline)):
                raise StillError("Printer camera capture timed out")
            data = os.read(stream.fileno(), count)
            if not data:
                raise StillError("Printer camera frame was truncated")
            buffer.extend(data)

        while b"\r\n\r\n" not in buffer and len(buffer) < MAX_HEADER:
            read(MAX_HEADER - len(buffer))
        header, separator, rest = buffer.partition(b"\r\n\r\n")
        if not separator or not header.startswith(BOUNDARY):
            raise StillError("Invalid printer camera multipart header")
        fields = {}
        for line in header[len(BOUNDARY):].split(b"\r\n"):
            name, colon, value = line.partition(b":")
            name = bytes(name).lower()
            if not colon or name in fields:
                raise StillError("Invalid printer camera multipart header")
            fields[name] = bytes(value).strip()
        length = fields.get(b"content-length", b"")
        if (set(fields) != {b"content-type", b"content-length"}
                or fields[b"content-type"].lower() != b"image/jpeg"
                or not re.fullmatch(rb"[1-9][0-9]{0,6}", length)):
            raise StillError("Invalid printer camera multipart header")
        size = int(length)
        if size > MAX_IMAGE:
            raise StillError("Printer camera frame exceeds size limit")
        buffer = rest
        trailer = b"\r\n" + BOUNDARY
        total = size + len(trailer)
        while len(buffer) < total:
            read(min(65536, total - len(buffer)))
        if buffer[size:total] != trailer:
            raise StillError("Invalid printer camera multipart boundary")
        return bytes(buffer[:size])


def validate_jpeg(image):
    """Check that the frame contains one complete JPEG marker stream."""
    if not image.startswith(b"\xff\xd8"):
        raise StillError("Invalid printer camera JPEG")
    offset, scanning = 2, False
    saw_scan = False
    while offset < len(image):
        if scanning:
            offset = image.find(b"\xff", offset)
            if offset < 0:
                break
        if image[offset] != 0xff:
            break
        while offset < len(image) and image[offset] == 0xff:
            offset += 1
        if offset == len(image):
            break
        marker = image[offset]
        offset += 1
        if scanning and (marker == 0 or 0xd0 <= marker <= 0xd7):
            continue
        if marker == 0xd9 and saw_scan and offset == len(image):
            return
        if marker < 0xc0 or 0xd0 <= marker <= 0xd9 or offset + 2 > len(image):
            break
        length = int.from_bytes(image[offset:offset + 2], "big")
        if length < 2 or offset + length > len(image):
            break
        offset += length
        scanning = marker == 0xda
        saw_scan = saw_scan or scanning
    raise StillError("Invalid or truncated printer camera JPEG")


def decode(image, deadline):
    """Require the camera's existing ffmpeg dependency to decode without errors."""
    validate_jpeg(image)
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise StillError("Install ffmpeg to validate the printer camera image")
    command = [ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-xerror",
               "-err_detect", "explode", "-threads", "1", "-f", "mjpeg", "-i", "pipe:0",
               "-f", "null", "-"]
    with isolated_process(command, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL) as process:
        try:
            process.communicate(image, timeout=remaining(deadline))
        except subprocess.TimeoutExpired:
            raise StillError("Printer camera capture timed out") from None
        if process.returncode != 0:
            raise StillError("Printer camera JPEG could not be decoded")


def capture() -> bytes:
    """Start a new read-only camera session and return one validated JPEG."""
    deadline = monotonic() + TIMEOUT
    try:
        with isolated_process([sys.executable, "-B", str(LIB / "x1_camera.py")],
                              stdin=subprocess.DEVNULL, stdout=subprocess.PIPE) as process:
            image = read_frame(process.stdout, deadline)
        decode(image, deadline)
        remaining(deadline)
        return image
    except OSError:
        raise StillError("Printer camera capture unavailable") from None
