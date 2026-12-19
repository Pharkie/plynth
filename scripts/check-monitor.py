"""Exercise X1 telemetry without connecting to a printer."""
import json
from pathlib import Path
import queue
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
from x1_monitor import telemetry, updates


class ReportsFixture:
    def __init__(self, report, events=()):
        self.report = report
        self.events = self
        self.pending = list(events)
        self.now = 0
        self.requests = []

    def wait(self, match):
        if not match({"ready": True}):
            raise AssertionError("Expected subscription readiness")

    def snapshot(self):
        return "firmware", self.report

    def request(self, group, **fields):
        self.requests.append((self.now, group, fields))

    def get(self, timeout):
        end = self.now + timeout
        if self.pending and self.pending[0][0] <= end:
            timestamp, event = self.pending.pop(0)
            self.now = max(timestamp, self.now)
            return timestamp, event
        self.now = end
        raise queue.Empty


class Telemetry(unittest.TestCase):
    def setUp(self):
        self.report = {
            "gcode_state": "FINISH", "subtask_name": "Fixture print",
            "mc_percent": 100, "mc_remaining_time": "0", "layer_num": 50,
            "total_layer_num": 50, "nozzle_temper": 229.5, "bed_temper": 60,
            "chamber_temper": 35, "nozzle_target_temper": 0, "bed_target_temper": 0,
            "print_error": 0, "device_serial": "fixture serial", "ipcam": {"token": "fixture token"},
            "ams": {"ams_exist_bits": "1", "tray_exist_bits": "5", "tray_now": "2", "ams": [
                {"id": "0", "tray": [
                    {"id": "0", "tray_type": "PLA", "tray_color": "abcdefFF", "remain": "42", "tag_uid": "fixture tag"},
                    {"id": "1", "tray_type": "PLA", "tray_color": "FFFFFF00", "remain": 70},
                    {"id": "2", "tray_type": "PETG", "tray_color": "123456", "remain": -1},
                ]},
            ]},
        }

    def test_occupied_spool_without_estimate(self):
        ams = self.report["ams"]
        ams["tray_exist_bits"] = "f"
        ams["ams"][0]["tray"] = [
            {"id": "0", "remain": "0", "tag_uid": "00000000", "tray_weight": "0"},
            {"id": "1", "remain": 0, "tag_uid": "00000001"},
            {"id": "2", "remain": 0, "tray_weight": "1000"},
            {"id": "3", "remain": 32},
        ]
        slots = telemetry(self.report)["slots"]
        self.assertFalse(any(slot["empty"] for slot in slots))
        self.assertEqual([slot["remaining"] for slot in slots], [None, 0, 0, 32])

    def test_allowlisted_status(self):
        status = telemetry(self.report)
        self.assertEqual(status, {
            "state": "FINISH", "job": "Fixture print", "percent": 100, "remaining": 0,
            "layer": 50, "layers": 50, "nozzle": 229.5, "bed": 60, "chamber": 35,
            "nozzleTarget": 0, "bedTarget": 0, "error": 0,
            "slots": [
                {"id": "A1", "material": "PLA", "colour": "#ABCDEF", "remaining": 42, "active": False, "empty": False},
                {"id": "A2", "material": None, "colour": None, "remaining": None, "active": False, "empty": True},
                {"id": "A3", "material": "PETG", "colour": "#123456", "remaining": None, "active": True, "empty": False},
                {"id": "A4", "material": None, "colour": None, "remaining": None, "active": False, "empty": True},
            ],
        })

    def test_packed_chamber_reading(self):
        report = {"device": {"ctc": {"info": {"temp": (60 << 16) | 32}}}}
        self.assertEqual(telemetry(report)["chamber"], 32)
        self.assertEqual(telemetry(report | {"chamber_temper": 34})["chamber"], 34)

    def test_unknown_and_invalid_values(self):
        status = telemetry({"gcode_file": r"C:\private\job.gcode", "mc_percent": 255,
                            "mc_remaining_time": False, "nozzle_temper": "NaN", "print_error": {}})
        self.assertEqual(status.pop("job"), "job.gcode")
        self.assertEqual(status.pop("slots"), [])
        self.assertTrue(all(value is None for value in status.values()))
        json.dumps(status, allow_nan=False)

    def test_stream_applies_deltas_and_refreshes(self):
        link = ReportsFixture(self.report, [
            (1, {"print": {"gcode_state": "RUNNING", "gcode_file": "/sdcard/Next.gcode", "mc_percent": 5}}),
            (2, {"print": {"ams": {"tray_now": "0", "ams": [{"id": "0", "tray": [{"id": "0", "remain": 40}]}]}}}),
            (5, {"print": {"ams": {"tray_exist_bits": "1"}, "print_error": 123}}),
            (10, {"print": {"fun": "0", "gcode_state": "IDLE"}}),
        ])
        stream = updates(link, clock=lambda: link.now, refresh_interval=9)
        self.assertEqual(next(stream)["state"], "FINISH")
        self.assertEqual(link.now, 0)
        running = next(stream)
        self.assertEqual((running["state"], running["job"], running["percent"]), ("RUNNING", "Next.gcode", 5))
        self.assertEqual((running["slots"][0]["remaining"], running["slots"][0]["colour"]), (40, "#ABCDEF"))
        self.assertTrue(running["slots"][0]["active"])
        self.assertFalse(running["slots"][2]["active"])
        changed = next(stream)
        self.assertEqual(changed["error"], 123)
        self.assertTrue(changed["slots"][2]["empty"])
        self.assertEqual(next(stream), telemetry({"gcode_state": "IDLE"}))
        self.assertEqual(link.now, 12)
        self.assertEqual(link.requests, [(9, "pushing", {"command": "pushall"})])

    def test_stream_times_out_without_status(self):
        link = ReportsFixture(self.report, [(12, {"print": {"command": "fixture"}})])
        stream = updates(link, clock=lambda: link.now, refresh_interval=5)
        with self.assertRaises(TimeoutError):
            list(stream)
        self.assertEqual(link.now, 20)


if __name__ == "__main__":
    unittest.main()
