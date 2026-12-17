"""Exercise camera framing without connecting to a printer."""
from io import BytesIO
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
from x1_camera import Camera, START_CODE, h264_packets


class CameraTests(unittest.TestCase):
    def test_early_control_packet(self):
        data = BytesIO(b"$\x01\x00\x03abcRTSP/1.0 200 OK\r\nSession: test\r\n\r\n")
        self.assertEqual(Camera("example", None, data, "").response(), (200, {"session": "test"}, b""))

    def test_fragment_sequence(self):
        start = b"\x80\x60\xff\xff" + bytes(8) + b"\x7c\x85abc"
        end = b"\x80\xe0\x00\x00" + bytes(8) + b"\x7c\x45def"
        self.assertEqual(list(h264_packets([start, end])), [(START_CODE + b"\x65abcdef", True)])
        self.assertEqual(list(h264_packets([start, end[:3] + b"\x01" + end[4:]])), [])


if __name__ == "__main__":
    unittest.main()
