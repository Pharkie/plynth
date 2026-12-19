"""Optional X1 Carbon LAN transport. No discovery, cloud fallback or settings changes."""
import ftplib
import hashlib
import io
import ipaddress
import json
from pathlib import Path
import queue
import re
import secrets
import socket
import ssl
import sys
import time

import paho.mqtt.client as mqtt
from cryptography import x509

sys.path.insert(0, str(Path(__file__).resolve().parent))
import x1_preflight as bed

STUDIO = Path.home() / "Library/Application Support/BambuStudio"
TARGET = Path.home() / ".config/plynth/x1.json"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def connection():
    require(TARGET.is_file(), "Set host and serial in ~/.config/plynth/x1.json first")
    target = json.loads(TARGET.read_text())
    host, serial = target["host"], target["serial"]
    address = ipaddress.IPv4Address(host)
    require(any(address in ipaddress.ip_network(net) for net in
                ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")), "Expected a local printer address")
    require(re.fullmatch(r"00M[A-Z0-9]{12}", serial), "Expected an X1 Carbon serial")
    # Only trust the printer CA from the installed local network plugin.
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    plugin = (STUDIO / "plugins/libbambu_networking.dylib").read_bytes()
    for pem in re.findall(b"-----BEGIN CERTIFICATE-----.*?-----END CERTIFICATE-----", plugin, re.S):
        try:
            cert = x509.load_pem_x509_certificate(pem)
            if "BBL CA" in cert.subject.rfc4514_string() and cert.extensions.get_extension_for_class(x509.BasicConstraints).value.ca:
                context.load_verify_locations(cadata=pem.decode())
        except (ValueError, x509.ExtensionNotFound):
            continue
    require(context.cert_store_stats()["x509_ca"], "Bambu printer CA unavailable")
    code = json.loads((STUDIO / "BambuStudio.conf").read_text()).get("access_code", {}).get(serial)
    require(code, "No saved Bambu Studio LAN login for this printer")
    return host, serial, context, code


class LocalMQTT(mqtt.Client):
    # Connect by local address, verify by serial. No reconnect or command replay.
    def _create_socket_connection(self):
        return socket.create_connection((self.address, 8883), timeout=6)


class Reports:
    def __init__(self, host, serial, context, code):
        self.client = c = LocalMQTT(mqtt.CallbackAPIVersion.VERSION2, reconnect_on_failure=False)
        c.address = host
        c.tls_set_context(context)
        c.username_pw_set("bblp", code)
        self.topic = "device/" + serial
        self.events = queue.Queue()

        def received(client, userdata, msg):
            try:
                self.events.put((time.monotonic(), json.loads(msg.payload)))
            except ValueError:
                pass

        c.on_connect = lambda client, *_: client.subscribe(self.topic + "/report")
        c.on_subscribe = lambda *_: self.events.put((time.monotonic(), {"ready": True}))
        c.on_message = received
        c.connect(serial, 8883, 30)
        c.loop_start()

    def wait(self, match, since=0):
        end = time.monotonic() + 15
        while time.monotonic() < end:
            try:
                received, event = self.events.get(timeout=max(0, end - time.monotonic()))
            except queue.Empty:
                break
            if received >= since and match(event):
                return event
        raise TimeoutError("No matching printer report")

    def request(self, group, **fields):
        seq = str(secrets.randbelow(900000) + 100000)
        msg = {group: {"sequence_id": seq, **fields}}
        self.client.publish(self.topic + "/request", json.dumps(msg)).wait_for_publish(timeout=5)
        return seq

    def snapshot(self):
        sent = time.monotonic()
        self.request("info", command="get_version")
        info = self.wait(lambda e: "module" in e.get("info", {}), sent)["info"]
        version = next((m.get("sw_ver") for m in info["module"] if m.get("name") == "ota"), None)
        require(version, "Firmware version unavailable")
        sent = time.monotonic()
        self.request("pushing", command="pushall")
        report = self.wait(lambda e: "fun" in e.get("print", {}) and "gcode_state" in e["print"], sent)["print"]
        return version, report

    def start(self, filename, slot, md5):
        try:
            seq = self.request("print", command="project_file", param="Metadata/plate_1.gcode",
                               project_id="0", profile_id="0", task_id="0", subtask_id="0",
                               subtask_name=filename.removesuffix(".gcode.3mf"), url="file:///sdcard/" + filename, md5=md5,
                               bed_type="auto", bed_leveling=True, flow_cali=True, layer_inspect=True,
                               vibration_cali=True, timelapse=False, use_ams=True, ams_mapping=[slot])
            result = self.wait(lambda e: e.get("print", {}).get("command") == "project_file"
                               and str(e["print"].get("sequence_id")) == seq)["print"]
        except Exception as exc:
            raise RuntimeError("Start unconfirmed. Check the printer before any retry.") from exc
        require(str(result.get("result")).lower() == "success", "Start not confirmed. Check the printer before retrying.")

    def close(self):
        self.client.disconnect()
        self.client.loop_stop()


class PrinterFTP(ftplib.FTP_TLS):
    # Implicit FTPS. The X1 expects the control TLS session on data sockets.
    def connect_printer(self, address, serial):
        self.host = address
        self.serial = serial
        raw = socket.create_connection((address, 990), timeout=self.timeout)
        self.af = raw.family
        self.sock = self.context.wrap_socket(raw, server_hostname=serial)
        self.file = self.sock.makefile("r", encoding=self.encoding)
        self.welcome = self.getresp()

    def ntransfercmd(self, cmd, rest=None):
        raw, size = ftplib.FTP.ntransfercmd(self, cmd, rest)
        return self.context.wrap_socket(raw, server_hostname=self.serial, session=self.sock.session), size


def upload(target, filename, data):
    host, serial, context, code = target
    with PrinterFTP(context=context, timeout=30) as ftp:
        ftp.connect_printer(host, serial)
        ftp.login("bblp", code)
        ftp.prot_p()
        ftp.cwd("/")
        ftp.storbinary("STOR " + filename, io.BytesIO(data))
        received = hashlib.sha256()
        ftp.retrbinary("RETR " + filename, received.update)
        require(received.digest() == hashlib.sha256(data).digest(), "Upload verification failed")


def summary(version, report):
    return {"firmware": version, "state": report["gcode_state"], "nozzle": report.get("nozzle_diameter"),
            "authorization_required": bool(int(report["fun"], 16) & 0x20000000)}


def check(status, report, job, slot):
    require(not status["authorization_required"], "Printer requires signed commands. Direct LAN sending is unavailable.")
    return check_job(status, report, job, slot)


def check_job(status, report, job, slot):
    bed.idle(report)
    require(report.get("sdcard") is True, "No confirmed printer SD card")
    require(job["printer"].startswith("Bambu Lab X1 Carbon ") and float(status["nozzle"]) == job["nozzle"], "Wrong printer or nozzle")
    require(len(job["material"]) == 1 and 0 <= slot < 4, "Choose one material and AMS slot A1 to A4")
    require(int(report["ams"]["tray_exist_bits"], 16) & (1 << slot), "No filament detected in that slot")
    trays = [t for a in report["ams"]["ams"] if str(a["id"]) == "0" for t in a["tray"] if str(t["id"]) == str(slot)]
    require(len(trays) == 1 and trays[0].get("tray_type") == job["material"][0], "AMS material does not match")
    colour = trays[0].get("tray_color", "")
    require(re.fullmatch("[a-fA-F0-9]{6,8}", colour), "Check the filament colour in the AMS")
    return colour


def confirm(job, slot, colour):
    phrase = f"PRINT {job['sha256'][:12]} A{slot+1} CLEAR"
    with open("/dev/tty", "w", encoding="utf-8") as terminal, open("/dev/tty", encoding="utf-8") as answer:
        terminal.write(f"Confirm {job['bed']!r} is fitted and clear, A{slot+1} ({colour}) is correct, "
                       f"and this print is approved. Type {phrase} to upload and start: ")
        terminal.flush()
        require(answer.readline().strip() == phrase, "Cancelled before upload")


def progress(link, filename):
    name = filename.removesuffix(".gcode.3mf")
    try:
        _, report = link.snapshot()
        require(report.get("subtask_name") == name and report.get("gcode_state") in ("PREPARE", "RUNNING")
                and report.get("print_error") == 0 and not report.get("hms"), "Job not confirmed")
    except Exception:
        print("Start acknowledged but live job unconfirmed. Check the printer before any retry.")
        return
    print(f"{name} {report['gcode_state']} {report.get('mc_percent', '?')}% "
          f"remaining {report.get('mc_remaining_time', '?')} min. Follow in More → Printer.")


def plugin_preflight(request):
    if not request or "plugin" not in request:
        return False
    require(request["plugin"] is True and set(request) == {"plugin", "job", "slot"},
            "Plugin preflight is strictly read-only; start, home and inspect are unavailable.")
    return True


def run(link, target, request, data):
    plugin = plugin_preflight(request)
    camera = bool(request and (plugin or request.get("inspect") or request.get("start")))
    version, report, image = bed.initial(link, camera)
    status = summary(version, report)
    print(json.dumps(status), flush=True)
    if not request:
        return
    if request.get("inspect"):
        if request.get("home") is True:
            bed.home_once(link, version, report, image)
        return
    job, slot = request["job"], request["slot"]
    require(hashlib.sha256(data).hexdigest() == job["sha256"], "Job changed since review")
    colour = check_job(status, report, job, slot) if plugin else check(status, report, job, slot)
    print(f"AMS A{slot+1} reports {job['material'][0]} {colour}", flush=True)
    if plugin:
        bed.fresh(image)
        print("Plugin authorization and submission remain untested. Stationary camera only; "
              "no print clearance granted. Nothing sent.", flush=True)
        return
    if request.get("start") is not True:
        print("Preflight only. Nothing sent.")
        return
    bed.review(image)
    confirm(job, slot, colour)
    # A prompt may have been open for minutes. Recheck before uploading.
    v, current = link.snapshot()
    require(v == version and current["gcode_state"] == report["gcode_state"]
            and check(summary(v, current), current, job, slot) == colour,
            "Printer or filament changed during confirmation")
    bed.fresh(image)
    filename = "plynth-" + job["sha256"][:12] + "-" + secrets.token_hex(4) + ".gcode.3mf"
    upload(target, filename, data)
    new_version, fresh = link.snapshot()
    new_colour = check(summary(new_version, fresh), fresh, job, slot)
    require(new_version == version and new_colour == colour and fresh["gcode_state"] == report["gcode_state"],
            "Printer or filament changed during upload")
    bed.fresh(image)
    link.start(filename, slot, job["gcode_md5"])
    progress(link, filename)


def main():
    # The Node CLI supplies the reviewed bytes and intent over a private pipe.
    request = json.loads(sys.stdin.buffer.readline())
    plugin_preflight(request)
    data = sys.stdin.buffer.read() if request else None
    target = connection()
    link = Reports(*target)
    try:
        run(link, target, request, data)
    finally:
        link.close()


if __name__ == "__main__":
    try:
        main()
    except (ValueError, RuntimeError) as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
    except Exception as exc:
        print(f"Printer communication failed ({type(exc).__name__}). Check the printer before retrying.", file=sys.stderr)
        sys.exit(1)
