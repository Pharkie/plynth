"""LAN print safety checks. No real connections, credentials or printer required."""
from contextlib import redirect_stdout
from unittest.mock import Mock, patch
import hashlib
import io
import queue
import sys
from pathlib import Path
import unittest
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'lib'))
import x1

original_upload = x1.upload


class Evidence(unittest.TestCase):
    def test_review(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "frame.jpg"
            path.write_bytes(b"one")
            image = (path, time.monotonic(), hashlib.sha256(b"one").digest())
            x1.bed.fresh(image)
            with self.assertRaises(ValueError):
                x1.bed.fresh((path, image[1]-121, image[2]))
            with patch("builtins.open", side_effect=[io.StringIO(), io.StringIO("CHECKED\n")]):
                with self.assertRaises(ValueError):
                    x1.bed.review(image, home=True)
            path.write_bytes(b"two")
            with self.assertRaises(ValueError):
                x1.bed.fresh(image)

    def test_live_identity(self):
        link = Mock()
        for name in ("other", "expected"):
            link.snapshot.return_value = ("v", dict(subtask_name=name, gcode_state="RUNNING",
                                                    print_error=0, mc_percent=12))
            with redirect_stdout(io.StringIO()) as log:
                x1.progress(link, "expected.gcode.3mf")
            self.assertEqual("12%" in log.getvalue(), name == "expected")


class Safety(unittest.TestCase):
    def setUp(self):
        self.link = Mock()
        self.data = b"fixture"
        self.job = dict(sha256=hashlib.sha256(self.data).hexdigest(), printer="Bambu Lab X1 Carbon 0.4 nozzle",
                        nozzle=0.4, material=["PETG"], gcode_md5="abcd", bed="Textured PEI Plate")
        self.report = dict(fun="0", gcode_state="FINISH", nozzle_diameter="0.4", print_error=0, sdcard=True,
                           ams=dict(tray_exist_bits="1", ams=[dict(id="0", tray=[dict(id="0", tray_type="PETG", tray_color="123456FF")])]))
        self.link.snapshot.return_value = ("01.12.01.00", self.report)
        self.frame = self.enterContext(patch.object(x1.bed, "frame", return_value=("path", 1, b"digest")))
        self.review = self.enterContext(patch.object(x1.bed, "review"))
        self.fresh = self.enterContext(patch.object(x1.bed, "fresh"))
        self.confirm = self.enterContext(patch.object(x1, "confirm"))
        self.upload = self.enterContext(patch.object(x1, "upload"))
        self.enterContext(redirect_stdout(io.StringIO()))

    def send(self, start=True):
        x1.run(self.link, None, {"job": self.job, "slot": 0, "start": start}, self.data)

    def test_blocked(self):
        self.review.side_effect = ValueError("Obstruction")
        with self.assertRaisesRegex(ValueError, "Obstruction"):
            self.send()
        self.confirm.assert_not_called()
        self.upload.assert_not_called()
        self.link.start.assert_not_called()
        self.link.request.assert_not_called()

    def test_stale_image(self):
        self.fresh.side_effect = [None, ValueError("Stale")]
        with self.assertRaisesRegex(ValueError, "Stale"):
            self.send()
        self.upload.assert_not_called()

    def test_home(self):
        v, r = self.link.snapshot.return_value
        r.update(fun="20011830F9CFF", home_flag=7, gcode_state="IDLE", subtask_name="", hms=[])
        self.link.events = queue.Queue()
        self.link.request.return_value = "22"
        def inspect():
            x1.run(self.link, None, {"inspect": True, "home": True}, None)
        for change in [dict(hms=[1]), dict(gcode_state="PAUSE"), dict(fun="0"), dict(home_flag=None)]:
            self.link.snapshot.return_value = (v, r | change)
            with self.assertRaises(ValueError):
                inspect()
        self.link.snapshot.return_value = (v, r)
        self.review.side_effect = ValueError("Blocked")
        with self.assertRaises(ValueError):
            inspect()
        self.review.side_effect = None
        self.link.request.assert_not_called()
        self.frame.side_effect = [("path",1,b"a"), ("path2",2,b"b")]
        for msg in [dict(sequence_id="22", command="back_to_center", result="success"),
                    dict(home_flag=6), dict(home_flag=7)]:
            self.link.events.put((float("inf"), {"print":msg}))
        inspect()
        self.link.request.assert_called_once_with("print", command="back_to_center")
        self.upload.assert_not_called()
        self.link.start.assert_not_called()

    def test_ack_alone(self):
        self.link.events.get.side_effect = [(time.monotonic(), {"print":dict(sequence_id="22",
            command="back_to_center", result="success", home_flag=7)}), queue.Empty]
        self.assertFalse(x1.bed.monitor(self.link, time.monotonic()-1, "22", 7))

    def test_preflight(self):
        self.send(False)
        self.upload.assert_not_called()
        self.confirm.assert_not_called()
        self.link.start.assert_not_called()

    def plugin_preflight(self, **extra):
        x1.run(self.link, None, {"plugin": True, "job": self.job, "slot": 0, **extra}, self.data)

    def assert_read_only(self):
        self.review.assert_not_called()
        self.confirm.assert_not_called()
        self.upload.assert_not_called()
        self.link.start.assert_not_called()
        self.link.request.assert_not_called()

    def test_plugin_preflight_signed_firmware(self):
        self.report["fun"] = "20011A30F9CFF"
        with redirect_stdout(io.StringIO()) as log:
            self.plugin_preflight()
        self.frame.assert_called_once_with()
        self.assertIn("Stationary, no movement requested. Review path", log.getvalue())
        self.assertIn("AMS A1 reports PETG 123456FF", log.getvalue())
        self.assertIn("Plugin authorization and submission remain untested", log.getvalue())
        self.assertIn("no print clearance granted", log.getvalue())
        self.assert_read_only()
        for start in (False, True):
            with self.assertRaisesRegex(ValueError, "requires signed commands"):
                self.send(start)
        self.assert_read_only()

    def test_plugin_preflight_rejects_mixed_intent(self):
        for change in [dict(start=True), dict(start=False), dict(inspect=True), dict(home=True), dict(plugin=False),
                       dict(plugin="true"), dict(other=True)]:
            with self.subTest(change=change), self.assertRaisesRegex(ValueError, "strictly read-only"):
                self.plugin_preflight(**change)
        self.frame.assert_not_called()
        self.link.snapshot.assert_not_called()
        self.assert_read_only()

    def test_plugin_preflight_common_checks(self):
        self.report["fun"] = "20011A30F9CFF"
        for change in [dict(gcode_state="PAUSE"), dict(print_error=10), dict(hms=[1]), dict(sdcard=False),
                       dict(nozzle_diameter="0.6"), dict(ams=dict(tray_exist_bits="0"))]:
            self.link.snapshot.return_value = ("01.12.01.00", self.report | change)
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.plugin_preflight()
        self.link.snapshot.return_value = ("01.12.01.00", self.report)
        for key, value in [("material", ["PLA"]), ("printer", "other"), ("sha256", "changed")]:
            with self.subTest(key=key), patch.dict(self.job, {key: value}), self.assertRaises(ValueError):
                self.plugin_preflight()
        self.fresh.side_effect = ValueError("Stale frame")
        with self.assertRaisesRegex(ValueError, "Stale frame"):
            self.plugin_preflight()
        self.assert_read_only()

    def test_rejections(self):
        for change in [dict(fun="20011A30F9CFF"), dict(gcode_state="RUNNING"), dict(sdcard=False),
                       dict(print_error=123), dict(nozzle_diameter="0.6"), dict(ams=dict(tray_exist_bits="0"))]:
            self.link.snapshot.return_value = ("01.12.01.00", self.report | change)
            with self.assertRaises(ValueError):
                self.send()
        self.link.snapshot.return_value = ("01.12.01.00", self.report)
        self.job["material"] = ["PLA"]
        with self.assertRaises(ValueError):
            self.send()
        self.upload.assert_not_called()
        self.link.start.assert_not_called()

    def test_cancel(self):
        self.confirm.side_effect = ValueError("Cancelled")
        with self.assertRaises(ValueError):
            self.send()
        self.upload.assert_not_called()

    def test_upload_failed(self):
        self.upload.side_effect = TimeoutError()
        with self.assertRaises(TimeoutError):
            self.send()
        self.link.start.assert_not_called()

    def test_busy_after_upload(self):
        v, r = self.link.snapshot.return_value
        self.link.snapshot.side_effect = [(v,r), (v,r), (v,r | dict(gcode_state="RUNNING"))]
        with self.assertRaises(ValueError):
            self.send()
        self.upload.assert_called_once()
        self.link.start.assert_not_called()

    def test_stale_report(self):
        client = object.__new__(x1.Reports)
        client.events = queue.Queue()
        client.events.put((1, "old"))
        client.events.put((3, "fresh"))
        self.assertEqual(client.wait(lambda _: True, since=2), "fresh")

    def test_single_start_and_ack(self):
        client = object.__new__(x1.Reports)
        client.request = Mock(return_value="21")
        ack = {"print": {"sequence_id": "21", "command": "project_file", "result": "SUCCESS"}}
        client.wait = lambda match: ack if match(ack) else None
        client.start("model.gcode.3mf", 2, "abcd")
        client.request.assert_called_once()
        payload = client.request.call_args.kwargs
        self.assertEqual(payload["url"], "file:///sdcard/model.gcode.3mf")
        self.assertEqual(payload["md5"], "abcd")
        self.assertTrue(payload["bed_leveling"])
        self.assertEqual(payload["ams_mapping"], [2])
        client.wait = Mock(side_effect=TimeoutError)
        client.request.reset_mock()
        with self.assertRaisesRegex(RuntimeError, "unconfirmed"):
            client.start("model.gcode.3mf", 2, "abcd")
        client.request.assert_called_once()

    def test_readback(self):
        with patch.object(x1, "PrinterFTP") as factory:
            ftp = factory.return_value.__enter__.return_value
            ftp.retrbinary.side_effect = lambda cmd, receive: receive(b"corrupt")
            with self.assertRaisesRegex(ValueError, "verification failed"):
                original_upload(("host","id",None,None), "model", self.data)
            ftp.prot_p.assert_called_once()
            ftp.storbinary.assert_called_once()
            ftp.retrbinary.assert_called_once()

    def test_confirmed(self):
        self.send()
        self.confirm.assert_called_once()
        self.upload.assert_called_once()
        self.link.start.assert_called_once_with(self.upload.call_args.args[1], 0, "abcd")


unittest.main()
