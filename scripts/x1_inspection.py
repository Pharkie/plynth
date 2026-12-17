"""Two-view inspection policy. Offline until a supervised X1 adapter is validated.

The adapter must report measured bed elevation (positive upwards), never a
commanded position. Its revision changes on unrelated printer, spool or job
changes, including changes during a capture. No default motion implementation.
"""
from dataclasses import dataclass
from math import isfinite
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
class Limits:
    low: float
    inspection: float
    high: float
    max_lift: float


def require(condition, reason):
    if not condition:
        raise ValueError("Inspection stopped. " + reason)


def measured(value):
    return type(value) in (int, float) and isfinite(value)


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
        findings = adapter.review(frame, areas)
        unchanged(expected)
        require(0 <= clock() - frame.captured <= 20, "Review expired.")
        for area in areas:
            require(isinstance(findings, dict) and findings.get(area) == "clear",
                    f"Obstructed or uncertain view of {area}.")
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
