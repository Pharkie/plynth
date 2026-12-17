"""LAN print safety checks. No real connections, credentials or printer required."""
from contextlib import redirect_stdout
from unittest.mock import Mock, patch
import hashlib
import io
import queue
import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'lib'))
import x1

original_upload = x1.upload


class Safety(unittest.TestCase):
    def setUp(self):
        self.link = Mock()
        self.data = b"fixture"
        self.job = dict(sha256=hashlib.sha256(self.data).hexdigest(), printer="Bambu Lab X1 Carbon 0.4 nozzle",
                        nozzle=0.4, material=["PETG"], gcode_md5="abcd", bed="Textured PEI Plate")
        self.report = dict(fun="0", gcode_state="FINISH", nozzle_diameter="0.4", print_error=0, sdcard=True,
                           ams=dict(tray_exist_bits="1", ams=[dict(id="0", tray=[dict(id="0", tray_type="PETG", tray_color="123456FF")])]))
        self.link.snapshot.return_value = ("01.12.01.00", self.report)
        self.confirm = self.enterContext(patch.object(x1, "confirm"))
        self.upload = self.enterContext(patch.object(x1, "upload"))
        self.enterContext(redirect_stdout(io.StringIO()))

    def send(self, start=True):
        x1.run(self.link, None, {"job": self.job, "slot": 0, "start": start}, self.data)

    def test_preflight(self):
        self.send(False)
        self.upload.assert_not_called()
        self.confirm.assert_not_called()
        self.link.start.assert_not_called()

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
