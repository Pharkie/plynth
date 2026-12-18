"""Synthetic positions only. Nothing connects to a printer."""
from dataclasses import replace
from hashlib import sha256
import unittest
from unittest.mock import Mock

from x1_inspection import Finding, Frame, Limits, OfflineReview, ReviewEvidence, State, inspect_plate


class Inspection(unittest.TestCase):
    def setUp(self):
        self.state = State("fixture", "IDLE", 0, True, 1, True, True)
        self.limits = Limits(0, 2, 3, 1)
        self.device = d = Mock()
        d.state.side_effect = lambda: self.state
        self.time = 10
        self.areas = {
            "plate": "clear", "parts": "clear", "debris": "clear",
            "travel path": "clear", "toolhead": "clear", "entire front lip": "clear",
            "purge lines": "clear", "flow strips": "clear", "small test prints": "clear",
        }
        d.review.side_effect = OfflineReview(lambda frame, request, area: self.areas[area],
                                             lambda: self.time)
        d.capture.side_effect = lambda: Frame(bytes([self.time]), self.time)
        d.raise_to_inspection.side_effect = self.move

    def review(self, frame, request):
        return ReviewEvidence(request.token, sha256(frame.image).hexdigest(), frame.captured,
                              self.time, tuple(Finding(area, self.areas[area]) for area in request.areas))

    def move(self, expected, limits):
        self.time += 1
        self.state = replace(expected, elevation=limits.inspection)

    def inspect(self):
        return inspect_plate(self.device, self.limits, lambda: self.time)

    def test_evidence(self):
        self.assertEqual(self.inspect(), (Frame(b'\n', 10), Frame(b'\x0b', 11), 1))
        self.assertEqual(self.device.show.call_count, 2)
        self.device.report_lift.assert_called_once_with(1)
        first, second = (call.args[1] for call in self.device.review.call_args_list)
        self.assertNotEqual(first.token, second.token)
        self.assertEqual(first.digest, sha256(b'\n').hexdigest())
        self.assertEqual(second.digest, sha256(b'\x0b').hexdigest())
        self.assertEqual(first.captured, 10)
        self.assertEqual(second.captured, 11)
        self.assertEqual(first.areas, ("plate", "parts", "debris", "travel path", "toolhead"))
        self.assertEqual(second.areas, first.areas + ("entire front lip", "purge lines", "flow strips", "small test prints"))

    def test_offline_answers(self):
        for answer in ("", None, True, "uncertain", "obstructed"):
            with self.subTest(answer=answer):
                self.areas["toolhead"] = answer
                with self.assertRaisesRegex(ValueError, "toolhead"):
                    self.inspect()
        self.device.raise_to_inspection.assert_not_called()

    def test_swapped_image_before_review(self):
        ask = Mock()
        review = OfflineReview(ask, lambda: self.time)
        self.device.review.side_effect = lambda frame, request: review(replace(frame, image=b"other"), request)
        with self.assertRaisesRegex(ValueError, "Displayed frame"):
            self.inspect()
        ask.assert_not_called()
        self.device.raise_to_inspection.assert_not_called()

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
        def changed(frame, request):
            self.state = replace(self.state, revision="changed")
            return self.review(frame, request)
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
            self.areas[area] = "obstructed"
            with self.assertRaisesRegex(ValueError, area):
                self.inspect()
            self.areas[area] = "clear"

    def test_invalid_evidence_stops_before_lift(self):
        invalid = {
            "no evidence": lambda e: None,
            "legacy findings": lambda e: self.areas,
            "wrong digest": lambda e: replace(e, digest=sha256(b"other").hexdigest()),
            "wrong token": lambda e: replace(e, token="old"),
            "wrong capture time": lambda e: replace(e, captured=e.captured - 1),
            "review before capture": lambda e: replace(e, reviewed=e.captured - 1),
            "future review": lambda e: replace(e, reviewed=self.time + 1),
            "nonfinite review": lambda e: replace(e, reviewed=float("nan")),
            "boolean capture time": lambda e: replace(e, captured=True),
            "missing area": lambda e: replace(e, findings=e.findings[:-1]),
            "additional area": lambda e: replace(e, findings=e.findings + (Finding("other", "clear"),)),
            "duplicate area": lambda e: replace(e, findings=e.findings + (e.findings[0],)),
            "invalid status": lambda e: replace(e, findings=(Finding("plate", "probably clear"),) + e.findings[1:]),
            "malformed finding": lambda e: replace(e, findings=("plate",) + e.findings[1:]),
            "malformed collection": lambda e: replace(e, findings=list(e.findings)),
        }
        for name, corrupt in invalid.items():
            with self.subTest(name=name):
                self.device.review.side_effect = lambda frame, request: corrupt(self.review(frame, request))
                with self.assertRaises(ValueError):
                    self.inspect()
        self.device.raise_to_inspection.assert_not_called()

    def test_review_expiry(self):
        def slow(frame, request):
            evidence = self.review(frame, request)
            self.time += 21
            return evidence
        self.device.review.side_effect = slow
        with self.assertRaisesRegex(ValueError, "expired"):
            self.inspect()
        self.device.raise_to_inspection.assert_not_called()

    def test_review_before_issuance(self):
        def show(frame):
            self.time += 1
        self.device.show.side_effect = show
        self.device.review.side_effect = lambda frame, request: replace(self.review(frame, request),
                                                                         reviewed=frame.captured)
        with self.assertRaisesRegex(ValueError, "timestamp"):
            self.inspect()
        self.device.raise_to_inspection.assert_not_called()

    def test_replay_across_inspections(self):
        saved = []

        def save(frame, request):
            evidence = self.review(frame, request)
            saved.append(evidence)
            return evidence

        initial = self.state
        self.device.review.side_effect = save
        self.inspect()
        self.device.raise_to_inspection.reset_mock()
        self.state = initial
        self.time = 10
        self.device.review.side_effect = lambda frame, request: saved[0]
        with self.assertRaisesRegex(ValueError, "different frame or request"):
            self.inspect()
        self.device.raise_to_inspection.assert_not_called()

    def test_replay_first_review_in_second_stage(self):
        saved = []

        def replay(frame, request):
            if not saved:
                saved.append(self.review(frame, request))
            return saved[0]

        self.device.review.side_effect = replay
        with self.assertRaisesRegex(ValueError, "different frame or request"):
            self.inspect()
        self.device.raise_to_inspection.assert_called_once()

    def test_no_measured_lift(self):
        self.device.raise_to_inspection.side_effect = None
        with self.assertRaises(ValueError):
            self.inspect()
        self.device.report_lift.assert_called_once_with(0)


if __name__ == "__main__":
    unittest.main()
