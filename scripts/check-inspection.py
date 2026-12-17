"""Synthetic positions only. Nothing connects to a printer."""
from dataclasses import replace
import unittest
from unittest.mock import Mock

from x1_inspection import Frame, Limits, State, inspect_plate


class Inspection(unittest.TestCase):
    def setUp(self):
        self.state = State("fixture", "IDLE", 0, True, 1, True, True)
        self.limits = Limits(0, 2, 3, 1)
        self.device = d = Mock()
        d.state.side_effect = lambda: self.state
        self.time = 10
        self.areas = {}
        d.review.side_effect = lambda frame, areas: {area: self.areas.get(area, "clear") for area in areas}
        d.capture.side_effect = lambda: Frame(bytes([self.time]), self.time)
        d.raise_to_inspection.side_effect = self.move

    def move(self, expected, limits):
        self.time += 1
        self.state = replace(expected, elevation=limits.inspection)

    def inspect(self):
        return inspect_plate(self.device, self.limits, lambda: self.time)

    def test_evidence(self):
        self.assertEqual(self.inspect(), (Frame(b'\n', 10), Frame(b'\x0b', 11), 1))
        self.assertEqual(self.device.show.call_count, 2)
        self.device.report_lift.assert_called_once_with(1)

    def test_stop_before_lift(self):
        initial = self.state
        for change in [dict(mode="RUNNING"), dict(mode="PAUSE"), dict(error=1), dict(stationary=False),
                       dict(elevation=None), dict(elevation=float("nan")), dict(elevation=-1),
                       dict(elevation=0), dict(head_clear=None), dict(path_clear=False)]:
            self.state = replace(initial, **change)
            with self.assertRaises(ValueError):
                self.inspect()
        self.state = initial
        self.areas["parts"] = "uncertain"
        with self.assertRaises(ValueError):
            self.inspect()
        self.device.raise_to_inspection.assert_not_called()

    def test_change_during_review(self):
        def changed(frame, areas):
            self.state = replace(self.state, revision="changed")
            return {area: "clear" for area in areas}
        self.device.review.side_effect = changed
        with self.assertRaises(ValueError):
            self.inspect()
        self.device.raise_to_inspection.assert_not_called()

    def test_missing_or_stale_frame(self):
        for frame in [None, Frame(b"", 10), Frame(b"old", 9)]:
            self.device.capture.side_effect = [frame]
            with self.assertRaises(ValueError):
                self.inspect()
        self.device.raise_to_inspection.assert_not_called()

    def test_second_view(self):
        initial = self.state
        for area in ("entire front lip", "purge lines", "flow strips", "small test prints"):
            self.state = initial
            self.areas = {area: "obstructed"}
            with self.assertRaisesRegex(ValueError, area):
                self.inspect()

    def test_no_measured_lift(self):
        self.device.raise_to_inspection.side_effect = None
        with self.assertRaises(ValueError):
            self.inspect()
        self.device.report_lift.assert_called_once_with(0)


if __name__ == "__main__":
    unittest.main()
