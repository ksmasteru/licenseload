"""Reading the design follow-up workbook (one row per valve or pump design).

The tracker sheet repeats stage names (planned date, actual date and progress
columns all say "3D Design"), and some headers are formulas pointing at the
Settings sheet. So columns are found from a few unique anchors ("Planned
Design Start", "Actual Design Start", "Overall Design Progress", ...) and the
stage columns are read by position next to them.
"""
from __future__ import annotations

import io
from datetime import date, datetime
from typing import Any

from openpyxl import load_workbook

from .excel import is_blank, norm, parse_date, sha256_of

DESIGN_STAGES = ["CALC", "D3", "D2", "REVIEW", "MFG"]
PRODUCT_STAGES = ["PM", "RFQ", "PROTO"]
STAGE_LABELS = {"CALC": "Calculation & Simulation", "D3": "3D Design", "D2": "2D Design", "REVIEW": "Design Review",
                "MFG": "Mfg Folder", "PM": "PM Approval", "RFQ": "Foundry RFQ", "PROTO": "Prototype & Test"}

# Unique headers, compared after norm(): lower case, accents and punctuation removed.
ANCHORS = {
    "code": ["id"],
    "family": ["family", "famille"],
    "model": ["product model", "product", "model", "produit"],
    "series": ["series", "serie"],
    "lead": ["design lead", "lead", "engineer", "responsable"],
    "co": ["co designer", "codesigner", "support", "co design"],
    "plannedStart": ["planned design start"],
    "plannedFinish": ["planned design finish"],
    "actualStart": ["actual design start"],
    "release": ["actual design mfg folder release date", "actual release date", "actual finish", "release date"],
    "protoPlanned": ["prototype test date planned"],
    "protoActual": ["prototype test date actual"],
    "overall": ["overall design progress"],
    "comment": ["blockers comments", "blockers", "comments", "commentaires"],
    "priority": ["priority", "priorite"],
    "nextAction": ["next action"],
}
REQUIRED = ("code", "model", "plannedStart", "overall")


def _find_header_row(ws) -> tuple[int, dict[str, int]] | None:
    """The first row (within 15) where the ID, model, planned start and overall progress headers all appear."""
    for r in range(1, min(ws.max_row, 15) + 1):
        found: dict[str, int] = {}
        for c in range(1, ws.max_column + 1):
            h = norm(ws.cell(r, c).value)
            if not h:
                continue
            for key, names in ANCHORS.items():
                if key not in found and h in names:
                    found[key] = c
                    break
        if all(k in found for k in REQUIRED):
            return r, found
    return None


def _pct(v: Any) -> float | str | None:
    """0..1, "NA" (stage does not apply) or None (blank)."""
    if is_blank(v):
        return None
    if isinstance(v, str):
        s = v.strip().upper()
        if s in ("NA", "N/A", "N.A.", "-"):
            return "NA"
        try:
            v = float(s.rstrip("%")) / (100 if s.endswith("%") else 1)
        except ValueError:
            return None
    if isinstance(v, (int, float)):
        x = float(v)
        if x > 1.0 and x <= 100.0:  # typed as 80 instead of 80%
            x = x / 100.0
        return max(0.0, min(1.0, round(x, 4)))
    return None


def _iso(d: date | None) -> str | None:
    return d.isoformat() if d else None


def _text(v: Any) -> str | None:
    if is_blank(v):
        return None
    s = " ".join(str(v).split())
    return None if s.upper() in ("NA", "N/A") and len(s) <= 3 else s


def _fmt(d: date | None) -> str:
    return d.strftime("%d %b %Y").lstrip("0") if d else ""


def _team(wb) -> list[str]:
    for ws in wb.worksheets:
        if norm(ws.title) != "team":
            continue
        names: list[str] = []
        for r in range(1, ws.max_row + 1):
            for c in range(1, min(ws.max_column, 6) + 1):
                if norm(ws.cell(r, c).value) == "name":
                    for rr in range(r + 1, ws.max_row + 1):
                        v = _text(ws.cell(rr, c).value)
                        if v and v.upper() != "NA":
                            names.append(v)
                    return names
    return []


def _settings(wb) -> dict[str, Any] | None:
    """Thresholds and stage weights from the Settings sheet, when it has the expected labels."""
    ws = next((s for s in wb.worksheets if norm(s.title) == "settings"), None)
    if ws is None:
        return None
    labels = {"at risk threshold": "atRisk", "delayed threshold": "delayed", "slip tolerance": "slipToleranceDays",
              "stale update warning": "staleDays"}
    stage_by_label = {norm(v): k for k, v in STAGE_LABELS.items()}
    stage_by_label["overall design progress"] = "DESIGN"
    out: dict[str, Any] = {"weights": {}, "productWeights": {}}
    for r in range(1, min(ws.max_row, 60) + 1):
        label = norm(ws.cell(r, 2).value)
        value = ws.cell(r, 3).value
        if not label or not isinstance(value, (int, float)):
            continue
        for start, key in labels.items():
            if label.startswith(start):
                out[key] = value
        st = stage_by_label.get(label)
        if st in DESIGN_STAGES:
            out["weights"][st] = float(value)
        elif st in PRODUCT_STAGES or st == "DESIGN":
            out["productWeights"][st] = float(value)
    return out if out["weights"] else None


def _report_date(wb, today: date) -> str | None:
    """The Settings sheet's "Report date": the day the tracker's percentages describe. Ignored when in the future."""
    ws = next((s for s in wb.worksheets if norm(s.title) == "settings"), None)
    if ws is None:
        return None
    for r in range(1, min(ws.max_row, 60) + 1):
        if norm(ws.cell(r, 2).value).startswith("report date"):
            v = ws.cell(r, 3).value
            d = v.date() if isinstance(v, datetime) else v if isinstance(v, date) else None
            return d.isoformat() if d and d <= today else None
    return None


def read_tracker(data: bytes, filename: str, today: date | None = None) -> dict[str, Any]:
    today = today or date.today()
    wb = load_workbook(io.BytesIO(data), data_only=True)
    target = None
    for ws in wb.worksheets:
        hit = _find_header_row(ws)
        if hit:
            target = (ws, *hit)
            break
    if target is None:
        raise ValueError("No sheet has the design tracker columns (ID, Product / Model, Planned Design Start, "
                         "Overall Design Progress).")
    ws, header_row, col = target
    width = ws.max_column

    def at(r: int, c: int | None) -> Any:
        return ws.cell(r, c).value if c and 1 <= c <= width else None

    ps, pf = col.get("plannedStart"), col.get("plannedFinish")
    plan_cols = {s: (pf + 1 + i if pf else None) for i, s in enumerate(DESIGN_STAGES)}
    a0 = col.get("actualStart")
    actual_cols = {s: (a0 + 1 + i if a0 else None) for i, s in enumerate(DESIGN_STAGES[:-1])}
    # The eight progress columns sit just before "Overall Design Progress".
    pct_cols = {s: col["overall"] - 8 + i for i, s in enumerate(DESIGN_STAGES + PRODUCT_STAGES)}

    designs: list[dict[str, Any]] = []
    issues: list[dict[str, str]] = []
    seen: set[str] = set()
    blank_as_na: dict[str, list[str]] = {}
    release_as_forecast: list[str] = []

    for r in range(header_row + 1, ws.max_row + 1):
        code = _text(at(r, col["code"]))
        model = _text(at(r, col["model"]))
        if not code or not model:
            continue
        code = code.upper()
        if code in seen:
            issues.append({"code": code, "text": f"{code} appears twice; only the first row was read."})
            continue
        seen.add(code)

        pct: dict[str, Any] = {}
        for s, c in pct_cols.items():
            v = _pct(at(r, c))
            if v is None:
                blank_as_na.setdefault(s, []).append(code)
                v = "NA"
            pct[s] = v

        p_start, p_finish = parse_date(at(r, ps)), parse_date(at(r, pf))
        a_start, release = parse_date(at(r, a0)), parse_date(at(r, col.get("release")))
        plan = {s: parse_date(at(r, c)) for s, c in plan_cols.items()}
        actual = {s: parse_date(at(r, c)) for s, c in actual_cols.items()}

        applicable = [s for s in DESIGN_STAGES if pct[s] != "NA"]
        complete = bool(applicable) and all(pct[s] >= 1 for s in applicable)
        if pct["MFG"] == "NA" and complete and release:
            issues.append({"code": code, "text": f"{code}: Mfg Folder % is blank but every other stage is at 100% and a "
                                                 f"release date is given, so it was read as released on {_fmt(release)}."})
        forecast = None
        if release and not complete:
            forecast, release = release, None
            release_as_forecast.append(code)

        if p_start and p_finish and p_finish < p_start:
            issues.append({"code": code, "text": f"{code}: planned finish ({_fmt(p_finish)}) is before planned start ({_fmt(p_start)})."})
        if a_start and a_start > today:
            issues.append({"code": code, "text": f"{code}: actual start ({_fmt(a_start)}) is in the future."})
        elif a_start and p_finish and a_start > p_finish and not complete:
            done = sum(1 for s in applicable if pct[s] > 0)
            if done:
                issues.append({"code": code, "text": f"{code}: actual start ({_fmt(a_start)}) is after the planned finish "
                                                     f"({_fmt(p_finish)}) although work is recorded on it; check the date."})
        given = [plan[s] for s in DESIGN_STAGES if plan[s]]
        if given and (given != sorted(given) or (p_start and min(given) < p_start)):
            issues.append({"code": code, "text": f"{code}: the planned stage dates are out of order or before the design start."})

        designs.append({
            "row": r,
            "code": code,
            "family": _text(at(r, col.get("family"))),
            "model": model,
            "series": _text(at(r, col.get("series"))),
            "lead": _text(at(r, col.get("lead"))),
            "co": _text(at(r, col.get("co"))),
            "priority": _text(at(r, col.get("priority"))),
            "plannedStart": _iso(p_start),
            "plannedFinish": _iso(p_finish),
            "planStages": {s: _iso(d) for s, d in plan.items()},
            "actualStart": _iso(a_start),
            "actualStages": {s: _iso(d) for s, d in actual.items()},
            "actualFinish": _iso(release),
            "forecastFinish": _iso(forecast),
            "protoPlanned": _iso(parse_date(at(r, col.get("protoPlanned")))),
            "protoActual": _iso(parse_date(at(r, col.get("protoActual")))),
            "pct": pct,
            "comment": _text(at(r, col.get("comment"))),
            "nextAction": _text(at(r, col.get("nextAction"))),
        })

    if release_as_forecast:
        issues.append({"code": "", "text": "The release date column holds a date for designs that are not finished "
                                           f"({', '.join(release_as_forecast)}); it was read as their forecast finish."})
    for s, codes in blank_as_na.items():
        if len(codes) == len(designs):
            continue  # a column nobody fills in, e.g. prototype stages
        issues.append({"code": "", "text": f"{STAGE_LABELS[s]} % is blank for {', '.join(codes)}; read as not applicable."})

    return {
        "sha256": sha256_of(data),
        "sheet": ws.title,
        "headerRow": header_row,
        "designs": designs,
        "issues": issues,
        "team": _team(wb),
        "settings": _settings(wb),
        "asOf": _report_date(wb, today),
    }
