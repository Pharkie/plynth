"""Stream a read-only, allowlisted view of X1 LAN reports."""
import json
import math
from pathlib import PurePosixPath
import queue
import re
import sys
import time


FIELDS = {
    "percent": "mc_percent",
    "remaining": "mc_remaining_time",
    "layer": "layer_num",
    "layers": "total_layer_num",
    "nozzle": "nozzle_temper",
    "bed": "bed_temper",
    "chamber": "chamber_temper",
    "nozzleTarget": "nozzle_target_temper",
    "bedTarget": "bed_target_temper",
    "error": "print_error",
}
STATUS_FIELDS = {*FIELDS.values(), "gcode_state", "subtask_name", "gcode_file", "ams", "device"}


def number(value):
    if isinstance(value, bool):
        return None
    try:
        value = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return value if math.isfinite(value) and value >= 0 else None


def integer(value):
    value = number(value)
    return int(value) if value is not None and value.is_integer() else None


def percentage(value):
    value = number(value)
    return value if value is not None and value <= 100 else None


def label(value):
    if isinstance(value, str):
        return "".join(char for char in value if char.isprintable()).strip()[:240] or None
    return None


def bitmap(value):
    if type(value) is int:
        return value if value >= 0 else None
    if isinstance(value, str) and re.fullmatch(r"[0-9a-fA-F]{1,16}", value):
        return int(value, 16)
    return None


def by_id(records):
    if not isinstance(records, list):
        return {}
    return {str(record["id"]): record for record in records if isinstance(record, dict) and "id" in record}


def merge(current, delta):
    merged = current | delta
    for field in ("ams", "tray", "device", "ctc", "info"):
        value = delta.get(field)
        if isinstance(value, dict):
            previous = current.get(field)
            merged[field] = merge(previous if isinstance(previous, dict) else {}, value)
        elif isinstance(value, list) and value:
            previous = by_id(current.get(field))
            for key, record in by_id(value).items():
                previous[key] = merge(previous.get(key, {}), record)
            merged[field] = list(previous.values())
    return merged


def slots(ams):
    if not isinstance(ams, dict):
        return []
    unit_bits = bitmap(ams.get("ams_exist_bits"))
    tray_bits = bitmap(ams.get("tray_exist_bits"))
    active = integer(ams.get("tray_now"))
    units = by_id(ams.get("ams"))
    result = []
    for unit in range(4):
        present = (unit_bits & (1 << unit)) if unit_bits is not None else str(unit) in units
        if not present:
            continue
        trays = by_id(units.get(str(unit), {}).get("tray"))
        for index in range(4):
            position = unit * 4 + index
            tray = trays.get(str(index), {})
            material = label(tray.get("tray_type"))
            empty = not bool(tray_bits & (1 << position)) if tray_bits is not None else material is None
            colour = tray.get("tray_color")
            if isinstance(colour, str) and re.fullmatch(r"[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?", colour):
                colour = "#" + colour[:6].upper()
            else:
                colour = None
            remaining = None if empty else percentage(tray.get("remain"))
            # Occupied generic spools can report a placeholder zero without an estimate.
            if remaining == 0 and not number(tray.get("tray_weight")) and not (label(tray.get("tag_uid")) or "").strip("0"):
                remaining = None
            result.append({
                "id": f"{'ABCD'[unit]}{index + 1}",
                "material": None if empty else material,
                "colour": None if empty else colour,
                "remaining": remaining,
                "active": not empty and active == position,
                "empty": empty,
            })
    return result


def telemetry(report):
    job = None
    for field in ("subtask_name", "gcode_file"):
        value = report.get(field)
        if isinstance(value, str):
            job = label(PurePosixPath(value.replace("\\", "/")).name)
            if job:
                break
    status = {
        "state": label(report.get("gcode_state")),
        "job": job,
        "slots": slots(report.get("ams")),
    }
    for name, key in FIELDS.items():
        parse = number
        if name in ("remaining", "layer", "layers", "error"):
            parse = integer
        elif name == "percent":
            parse = percentage
        status[name] = parse(report.get(key))
    if status["chamber"] is None:
        value = report
        for key in ("device", "ctc", "info", "temp"):
            value = value.get(key) if isinstance(value, dict) else None
        if integer(value) is not None:
            current = int(value) & 0xffff
            if current < 150:
                status["chamber"] = current
    return status


def updates(link, clock=time.monotonic, interval=4, refresh_interval=30):
    link.wait(lambda event: event.get("ready"))
    _, report = link.snapshot()
    last_report = clock()
    next_emit = last_report + interval
    next_refresh = last_report + refresh_interval
    yield telemetry(report)

    while True:
        now = clock()
        if now - last_report >= refresh_interval + 15:
            raise TimeoutError("Printer stopped reporting")
        if now >= next_refresh:
            link.request("pushing", command="pushall")
            next_refresh = now + refresh_interval
        if now >= next_emit:
            next_emit = now + interval
            yield telemetry(report)

        try:
            received, event = link.events.get(timeout=max(0, min(next_emit, next_refresh) - clock()))
        except queue.Empty:
            continue
        delta = event.get("print") if isinstance(event, dict) else None
        if isinstance(delta, dict) and STATUS_FIELDS.intersection(delta):
            last_report = max(last_report, received)
            if "fun" in delta and "gcode_state" in delta:
                report = delta
            else:
                if "gcode_file" in delta and delta["gcode_file"] != report.get("gcode_file"):
                    report = report.copy()
                    report.pop("subtask_name", None)
                report = merge(report, delta)


def main():
    try:
        from x1 import Reports, connection

        link = Reports(*connection())
        try:
            for status in updates(link):
                print(json.dumps(status, allow_nan=False), flush=True)
        finally:
            link.close()
    except BrokenPipeError:
        return 0
    except Exception as exc:
        print(f"Printer status unavailable ({type(exc).__name__}).", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
