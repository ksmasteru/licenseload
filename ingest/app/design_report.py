"""Builds the design follow-up export: where design time goes, as an Excel workbook with native charts."""
from __future__ import annotations

import io
from typing import Any

from openpyxl import Workbook
from openpyxl.chart import BarChart, Reference
from openpyxl.styles import Alignment, Font, PatternFill

from .report import H2, HEAD, ORANGE, TITLE, _table, _widths

LATE_FILL = PatternFill("solid", fgColor="FBE4D7")
RISK_FILL = PatternFill("solid", fgColor="F6EAD2")
PCT = "0%"
DAYS = "0.0"


def _sheet_rows(ws, first: int, count: int, formats: dict[int, str]) -> None:
    for r in range(first + 1, first + 1 + count):
        for col, fmt in formats.items():
            ws.cell(row=r, column=col).number_format = fmt


def build_designs_report(data: dict[str, Any]) -> bytes:
    wb = Workbook()

    # ---- Summary: headline, time lost by cause, where designs wait
    ws = wb.active
    ws.title = "Summary"
    ws["A1"] = data.get("title", "Design follow-up")
    ws["A1"].font = TITLE
    ws["A2"] = data.get("headline", "")
    ws["A2"].alignment = Alignment(wrap_text=True, vertical="top")
    ws.merge_cells("A2:G2")
    ws.row_dimensions[2].height = 48
    facts = [("Generated", data.get("generatedAt", "")), ("Basis", data.get("basis", ""))]
    facts += [(k, v) for k, v in data.get("facts", [])]
    for i, (k, v) in enumerate(facts, start=4):
        ws.cell(row=i, column=1, value=k).font = HEAD
        ws.cell(row=i, column=2, value=v)
    row = 4 + len(facts) + 1

    lost = data.get("timeLost", [])
    ws.cell(row=row, column=1, value="Time lost by cause (calendar days): blocked time, and days added to forecast finishes").font = H2
    first = row + 1
    row = _table(ws, first, ["Cause", "Group", "Times blocked", "Days blocked", "Average days each", "Designs",
                             "Forecast moved later (times)", "Days added to forecasts"],
                 [[t["reason"], t["group"], t["occurrences"], t["days"], t["avgDays"], t["designs"], t.get("slipCount", 0),
                   t.get("slipDays", 0)] for t in lost])
    _sheet_rows(ws, first, len(lost), {4: DAYS, 5: DAYS})
    if lost:
        chart = BarChart()
        chart.type, chart.title = "bar", "Days blocked by cause"
        chart.y_axis.title, chart.height, chart.width, chart.legend = "Days", 7.5, 16, None
        chart.add_data(Reference(ws, min_col=4, min_row=first, max_row=first + len(lost)), titles_from_data=True)
        chart.set_categories(Reference(ws, min_col=1, min_row=first + 1, max_row=first + len(lost)))
        chart.series[0].graphicalProperties.solidFill = ORANGE
        chart.x_axis.scaling.orientation = "maxMin"
        ws.add_chart(chart, f"J{first}")
    row += 1

    stages = data.get("stages", [])
    ws.cell(row=row, column=1, value="Where open designs are").font = H2
    first = row + 1
    row = _table(ws, first, ["Stage", "Open designs", "Past planned finish", "Days past planned finish",
                             "Average days in stage (known)", "Planned days (average)"],
                 [[s["stage"], s["open"], s["overdue"], s["daysOverdue"], s.get("avgDaysInStage"), s.get("avgPlannedDays")]
                  for s in stages])
    _sheet_rows(ws, first, len(stages), {5: DAYS, 6: DAYS})
    _widths(ws, [34, 26, 14, 22, 26, 22, 26, 24])

    # ---- Designs: the tracker as of today
    designs = data.get("designs", [])
    wd = wb.create_sheet("Designs")
    heads = ["ID", "Category", "Family", "Product / Model", "Design lead", "Co-designer", "Status", "Current stage",
             "Progress", "Planned %", "Planned start", "Planned finish", "Actual start", "Forecast finish", "Actual finish",
             "Days late", "Blocked by", "Blocked since", "Days blocked (total)", "Next action", "Blockers / comments",
             "Last update"]
    _table(wd, 1, heads, [[d.get("code"), d.get("category"), d.get("family"), d.get("model"), d.get("lead"), d.get("co"),
                           d.get("health"), d.get("stage"), d.get("progress"), d.get("plannedPct"), d.get("plannedStart"),
                           d.get("plannedFinish"), d.get("actualStart"), d.get("forecastFinish"), d.get("actualFinish"),
                           d.get("daysLate"), d.get("blockedReason"), d.get("blockedSince"), d.get("blockedDays"),
                           d.get("nextAction"), d.get("comment"), d.get("lastUpdate")] for d in designs])
    _sheet_rows(wd, 1, len(designs), {9: PCT, 10: PCT, 19: DAYS})
    for i, d in enumerate(designs, start=2):
        fill = LATE_FILL if d.get("health") == "Delayed" else RISK_FILL if d.get("health") == "At risk" else None
        if fill:
            wd.cell(row=i, column=7).fill = fill
    wd.freeze_panes = "E2"
    wd.auto_filter.ref = f"A1:V{len(designs) + 1}"
    _widths(wd, [8, 9, 16, 20, 13, 13, 12, 22, 9, 10, 12, 12, 12, 13, 12, 9, 30, 13, 12, 30, 50, 18])

    # ---- People (only in exports made by leads)
    people = data.get("people")
    if people:
        wp = wb.create_sheet("People")
        _table(wp, 1, ["Engineer", "Active (lead)", "Active (co-designer)", "Past planned finish", "Released", "Released on time",
                       "Average finish slip (days)", "Days blocked", "Main cause", "Days since last update"],
               [[p["name"], p["active"], p["coActive"], p["late"], p["released"], p["releasedOnTime"], p.get("avgSlip"),
                 p["blockedDays"], p.get("topReason"), p.get("daysSinceUpdate")] for p in people])
        _sheet_rows(wp, 1, len(people), {7: DAYS, 8: DAYS})
        _widths(wp, [16, 13, 19, 18, 10, 16, 24, 13, 34, 21])

    # ---- History: every recorded change, the evidence behind the numbers
    events = data.get("events", [])
    wh = wb.create_sheet("History")
    _table(wh, 1, ["Recorded", "Happened", "Design", "What", "Stage", "From", "To", "Reason", "Note", "By"],
           [[e.get("at"), e.get("effective"), e.get("code"), e.get("type"), e.get("stage"), e.get("from"), e.get("to"),
             e.get("reason"), e.get("note"), e.get("by")] for e in events])
    wh.freeze_panes = "A2"
    _widths(wh, [18, 18, 9, 16, 22, 12, 12, 34, 50, 18])

    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()
