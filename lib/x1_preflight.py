"""Stationary review and a separate, supervised X1 native reference cycle."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
import queue
import tempfile
import time

import x1_still


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def frame():
    taken = time.monotonic()
    data = x1_still.capture()
    with tempfile.NamedTemporaryFile(prefix="plynth-bed-", suffix=".jpg", delete=False) as f:
        f.write(data)
    return Path(f.name), taken, sha256(data).digest()


def fresh(image):
    path, taken, digest = image
    require(0 <= time.monotonic() - taken <= 120 and sha256(path.read_bytes()).digest() == digest,
            "Camera review expired or changed. Inspect again.")


def idle(r):
    require(r.get("gcode_state") in ("IDLE", "FINISH") and r.get("print_error") == 0
            and not r.get("hms"), "Printer busy or reporting a fault")


def initial(link, camera):
    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(frame) if camera else None
        link.wait(lambda e: e.get("ready"))
        v, r = link.snapshot()
        if not future:
            return v, r, None
        idle(r)
        image = future.result()
    show(image, "Stationary, no movement requested")
    return v, r, image


def show(image, label):
    fresh(image)
    print(f"{label}. Review {image[0]}", flush=True)
    print("Check the entire plate including front lip, purge strips, small parts and travel path. "
          "Stop for objects or loose material. Ignore only known flat marks. "
          "Physically check hidden areas.", flush=True)


def review(image, home=False):
    phrase = "HOME CLEAR" if home else "CHECKED"
    action = ("Supervise one native home with hands outside, exclusive control and all travel clear."
              if home else "Confirm the camera review and physical clearance of any blind spots.")
    with open("/dev/tty", "w") as terminal, open("/dev/tty") as answer:
        print(f"{action} Only if empty and safe, type {phrase}. Otherwise press Return to stop.", file=terminal, flush=True)
        require(answer.readline().strip() == phrase, "Obstructed, uncertain or cancelled. Stopped.")
    fresh(image)


def eligible(v, r):
    idle(r)
    flags = int(r["fun"], 16)
    require(v == "01.12.01.00" and flags & (1 << 32) and not flags & 0x20000000,
            "Unsupported native home configuration")
    require(r["gcode_state"] == "IDLE" and r.get("subtask_name") == ""
            and type(r.get("home_flag")) is int, "Cannot confirm idle axes")
    return r["home_flag"] & 7


def monitor(link, since, seq, before):
    end = since + 80
    acknowledged = False
    partial = False
    last = before
    while time.monotonic() < end:
        try:
            received, event = link.events.get(timeout=max(0, end - time.monotonic()))
        except queue.Empty:
            break
        if received < since:
            continue
        r = event.get("print", {})
        require(r.get("gcode_state", "IDLE") == "IDLE" and not r.get("subtask_name")
                and r.get("print_error", 0) == 0 and not r.get("hms"), "State changed during home")
        if r.get("command") == "back_to_center" and str(r.get("sequence_id")) == seq:
            require(str(r.get("result")).lower() == "success", "Home declined")
            acknowledged = True
        if "home_flag" in r:
            axes = r["home_flag"] & 7
            if axes != last:
                print(f"Homed axes mask {last} -> {axes}", flush=True)
                last = axes
            partial |= axes != 7
        if acknowledged and partial and last == 7:
            return True
    return False


def home_once(link, version, report, image):
    before = eligible(version, report)
    review(image, home=True)
    require(eligible(*link.snapshot()) == before, "Axes changed during review")
    fresh(image)
    since = time.monotonic()
    print("Requesting one native home. Do not retry or reach inside.", flush=True)
    try:
        seq = link.request("print", command="back_to_center")
        transitioned = monitor(link, since, seq, before)
        after = eligible(*link.snapshot())
        second = frame()
        show(second, "After home request, Z distance unavailable")
        require(transitioned and after == 7, "No verified homing transition")
        require(second[2] != image[2], "Repeated camera frame")
        require(eligible(*link.snapshot()) == 7, "Axes changed")
    except Exception as exc:
        raise RuntimeError("Home unconfirmed. Check printer in person. Do not retry.") from exc
    print(f"All axes referenced in {time.monotonic()-since:.1f}s including camera check. "
          "No print clearance granted.", flush=True)
