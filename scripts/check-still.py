"""Offline checks for one-frame camera capture. Never start the real relay."""

from pathlib import Path
import os
import shutil
import signal
import subprocess
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))
import x1_still as still


# A synthetic one-pixel greyscale baseline JPEG with a zero-valued DC block.
def segment(marker, body):
    return b"\xff" + bytes([marker]) + (len(body) + 2).to_bytes(2, "big") + body


TABLE = bytes([1] + [0] * 16)
JPEG = (b"\xff\xd8" + segment(0xdb, b"\x00" + b"\x01" * 64)
        + segment(0xc0, bytes.fromhex("080001000101011100"))
        + segment(0xc4, b"\x00" + TABLE + b"\x10" + TABLE)
        + segment(0xda, bytes.fromhex("010100003f00")) + b"\x3f\xff\xd9")


def multipart(image, length=None):
    header = b"--frame\r\nContent-type: image/jpeg\r\nContent-length: %d\r\n\r\n"
    return header % (len(image) if length is None else length) + image + b"\r\n--frame\r\n"


class StillTests(unittest.TestCase):
    def read(self, data):
        source = [sys.executable, "-B", "-c", f"import sys; sys.stdout.buffer.write({data!r})"]
        with still.isolated_process(source, stdout=subprocess.PIPE) as process:
            return still.read_frame(process.stdout, still.monotonic() + 2)

    def test_multipart(self):
        self.assertEqual(self.read(multipart(JPEG) + multipart(b"next")), JPEG)

    def test_bad_multipart(self):
        valid = multipart(JPEG)
        for data in (valid[1:], valid[:-1], valid[:-14], multipart(JPEG, len(JPEG) + 1),
                     multipart(JPEG, len(JPEG) - 1), multipart(JPEG, still.MAX_IMAGE + 1),
                     valid.replace(b"image/jpeg", b"text/other"),
                     valid.replace(b"Content-length:", b"Content-length: 0\r\nContent-length:"),
                     valid.replace(b"Content-length:", b"X: " + b"x" * 1024 + b"\r\nContent-length:")):
            with self.subTest(data=data[:80]), self.assertRaises(still.StillError):
                self.read(data)

    def test_invalid_jpeg(self):
        still.validate_jpeg(JPEG)
        for image in (b"", b"\xff\xd8\xff\xd9", JPEG[:-1], JPEG + JPEG,
                      JPEG[:6] + b"\x00" * 10, JPEG[:-2] + b"\xff\xd8\xff\xd9"):
            with self.subTest(image=image[:30]), self.assertRaises(still.StillError):
                still.validate_jpeg(image)

    def test_timeout_and_cleanup(self):
        source = [sys.executable, "-B", "-c", "import time; time.sleep(60)"]
        with self.assertRaisesRegex(still.StillError, "timed out"):
            with still.isolated_process(source, stdout=subprocess.PIPE) as process:
                still.read_frame(process.stdout, still.monotonic() + 0.1)
        self.assertEqual(process.returncode, -signal.SIGTERM)
        with self.assertRaises(ProcessLookupError):
            os.killpg(process.pid, 0)

    @unittest.skipUnless(shutil.which("ffmpeg"), "ffmpeg not installed")
    def test_decode(self):
        still.decode(JPEG, still.monotonic() + 5)
        # Valid marker framing, but no image header or quantization tables.
        invalid = b"\xff\xd8" + segment(0xda, bytes.fromhex("010100003f00")) + b"\x3f\xff\xd9"
        with self.assertRaises(still.StillError):
            still.decode(invalid, still.monotonic() + 5)

    @unittest.skipUnless(shutil.which("ffmpeg"), "ffmpeg not installed")
    def test_capture_uses_fresh_worker_and_cleans_up(self):
        popen = subprocess.Popen
        workers = []

        def offline_worker(command, **options):
            if Path(command[-1]).name != "x1_camera.py":
                return popen(command, **options)
            self.assertEqual(command, [sys.executable, "-B", str(still.LIB / "x1_camera.py")])
            self.assertEqual(options["cwd"], still.LIB)
            self.assertIs(options["start_new_session"], True)
            source = [sys.executable, "-B", "-c", "import sys,time; "
                      f"sys.stdout.buffer.write({multipart(JPEG)!r}); "
                      "sys.stdout.flush(); time.sleep(60)"]
            process = popen(source, **options)
            workers.append(process)
            return process

        with patch.object(still.subprocess, "Popen", side_effect=offline_worker):
            self.assertEqual(still.capture(), JPEG)
            self.assertEqual(still.capture(), JPEG)
        self.assertEqual(len(workers), 2)
        for process in workers:
            self.assertEqual(process.returncode, -signal.SIGTERM)
            with self.assertRaises(ProcessLookupError):
                os.killpg(process.pid, 0)


if __name__ == "__main__":
    unittest.main()
