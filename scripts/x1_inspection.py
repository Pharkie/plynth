"""Two-view inspection policy. Offline until a supervised X1 adapter is validated.

The adapter must report measured bed elevation (positive upwards), never a
commanded position. Its revision changes on unrelated printer, spool or job
changes, including changes during a capture. No default motion implementation.
"""
from dataclasses import dataclass
from hashlib import sha256
from math import isfinite
from secrets import token_hex
from time import monotonic


@dataclass(frozen=True)
class State:
    revision: str
    mode: str
    error: int
    stationary: bool
    elevation: float
    path_clear: bool
    head_clear: bool


@dataclass(frozen=True)
class Frame:
    image: bytes
    captured: float


@dataclass(frozen=True)
class ReviewRequest:
    """One offline review challenge for a specific displayed frame."""
    token: str
    digest: str
    captured: float
    issued: float
    areas: tuple[str, ...]


@dataclass(frozen=True)
class Finding:
    area: str
    status: str


@dataclass(frozen=True)
class ReviewEvidence:
    token: str
    digest: str
    captured: float
    reviewed: float
    findings: tuple[Finding, ...]


@dataclass(frozen=True)
class Limits:
    low: float
    inspection: float
    high: float
    max_lift: float


def require(condition, reason):
    if not condition:
        raise ValueError("Inspection stopped. " + reason)


def measured(value):
    return type(value) is int or (type(value) is float and isfinite(value))


class OfflineReview:
    """Use as adapter.review after adapter.show has displayed the offline frame.

    ask receives the frame, review request and one area. A reviewer must
    explicitly choose clear, obstructed or uncertain for each area.
    """
    def __init__(self, ask, clock=monotonic):
        self.ask = ask
        self.clock = clock

    def __call__(self, frame, request):
        digest = sha256(frame.image).hexdigest()
        require(digest == request.digest and frame.captured == request.captured,
                "Displayed frame does not match review request.")
        findings = []
        for area in request.areas:
            require(request.issued <= self.clock() <= frame.captured + 20, "Review expired.")
            answer = self.ask(frame, request, area)
            require(type(answer) is str and answer in ("clear", "obstructed", "uncertain"),
                    f"Missing or invalid finding for {area}.")
            findings.append(Finding(area, answer))
        result = ReviewEvidence(request.token, digest, frame.captured, self.clock(), tuple(findings))
        validate_review(request, result, self.clock())
        return result


def validate_review(request, evidence, now):
    """Fail closed on incomplete, unbound or expired explicit findings."""
    require(type(evidence) is ReviewEvidence, "Missing explicit review evidence.")
    require(type(evidence.token) is str and evidence.token == request.token
            and type(evidence.digest) is str and evidence.digest == request.digest
            and measured(evidence.captured) and evidence.captured == request.captured,
            "Review refers to a different frame or request.")
    require(measured(evidence.reviewed) and measured(now)
            and request.captured <= request.issued <= evidence.reviewed <= now
            and now - request.captured <= 20, "Review expired or timestamp invalid.")
    require(type(evidence.findings) is tuple, "Malformed review findings.")
    findings = {}
    for finding in evidence.findings:
        require(type(finding) is Finding and type(finding.area) is str
                and finding.area in request.areas and finding.area not in findings
                and type(finding.status) is str and finding.status in ("clear", "obstructed", "uncertain"),
                "Invalid or duplicate review finding.")
        findings[finding.area] = finding.status
    for area in request.areas:
        require(findings.get(area) == "clear", f"Obstructed or uncertain view of {area}.")


def inspect_plate(adapter, limits, clock=monotonic):
    """Return evidence for review only. Never grant print approval."""
    initial = adapter.state()

    def check(state):
        require(state.mode in ("IDLE", "FINISH") and type(state.error) is int and state.error == 0
                and state.stationary is True, "Printer busy, moving or reporting an error.")
        require(initial.revision and state.revision == initial.revision and state.mode == initial.mode,
                "Printer state changed.")
        require(measured(state.elevation), "Bed position unknown.")
        return state

    def unchanged(expected):
        require(check(adapter.state()) == expected, "Position or clearance changed.")

    def view(expected, areas, previous=None):
        unchanged(expected)
        start = clock()
        frame = adapter.capture()
        require(isinstance(frame, Frame) and isinstance(frame.image, bytes) and frame.image
                and measured(frame.captured) and start <= frame.captured <= clock(),
                "Missing or stale image.")
        require(previous is None or (frame.captured > previous.captured and frame.image != previous.image),
                "Repeated camera image.")
        adapter.show(frame)
        issued = clock()
        require(measured(issued) and 0 <= issued - frame.captured <= 20,
                "Review expired.")
        request = ReviewRequest(token_hex(16), sha256(frame.image).hexdigest(),
                                frame.captured, issued, areas)
        evidence = adapter.review(frame, request)
        unchanged(expected)
        validate_review(request, evidence, clock())
        return frame

    check(initial)
    base = ("plate", "parts", "debris", "travel path", "toolhead")
    first = view(initial, base)
    require(initial.head_clear is True and initial.path_clear is True, "Cannot prove safe travel.")
    require(isinstance(limits, Limits) and all(measured(v) for v in vars(limits).values())
            and limits.low <= initial.elevation < limits.inspection <= limits.high
            and limits.inspection - initial.elevation <= limits.max_lift, "No validated bounded lift.")
    unchanged(initial)
    # Adapter must atomically enforce the expected state and bounds at execution.
    adapter.raise_to_inspection(initial, limits)
    final = adapter.state()
    delta = final.elevation - initial.elevation if measured(final.elevation) else None
    adapter.report_lift(delta)
    check(final)
    require(final.elevation == limits.inspection and final.path_clear is True and final.head_clear is True,
            "Inspection position unconfirmed.")
    second = view(final, base + ("entire front lip", "purge lines", "flow strips", "small test prints"), first)
    return first, second, delta
