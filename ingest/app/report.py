"""Builds the license capacity report as an Excel workbook with native charts."""
from __future__ import annotations

import io
import re
from typing import Any

from openpyxl import Workbook
from openpyxl.chart import BarChart, Reference
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

BLUE, ORANGE, AMBER, INK, MUTED = "1E5E96", "C8440C", "A26700", "17232C", "5A6872"
HEAD = Font(bold=True, color=MUTED)
TITLE = Font(bold=True, size=16, color=INK)
H2 = Font(bold=True, size=12, color=INK)
FILL = PatternFill("solid", fgColor="EEF2F4")


def _safe_title(name: str) -> str:
    return re.sub(r"[\[\]:*?/\\]", "-", name)[:31]


def _table(ws, row: int, headers: list[str], rows: list[list[Any]], col: int = 1) -> int:
    for i, h in enumerate(headers):
        c = ws.cell(row=row, column=col + i, value=h)
        c.font, c.fill = HEAD, FILL
    for r, values in enumerate(rows, start=1):
        for i, v in enumerate(values):
            ws.cell(row=row + r, column=col + i, value=v)
    return row + len(rows) + 1


def _widths(ws, widths: list[int]) -> None:
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w


def build_capacity_report(data: dict[str, Any]) -> bytes:
    wb = Workbook()
    licenses = data.get("licenses", [])

    # ---- Summary
    ws = wb.active
    ws.title = "Summary"
    ws["A1"] = data.get("title", "License capacity report")
    ws["A1"].font = TITLE
    ws["A2"] = data.get("lead", "")
    ws["A2"].alignment = Alignment(wrap_text=True, vertical="top")
    ws.merge_cells("A2:H2")
    ws.row_dimensions[2].height = 48
    src = data.get("source", {})
    facts = [
        ("Generated", data.get("generatedAt", "")),
        ("Period", f'{data.get("period", {}).get("from", "")} to {data.get("period", {}).get("to", "")}'),
        ("Data", src.get("fileName", "")),
        ("Uploaded", src.get("uploadedAt", "")),
        ("File fingerprint (SHA-256)", src.get("sha256", "")),
        ("Basis", data.get("basis", "")),
    ]
    for i, (k, v) in enumerate(facts, start=4):
        ws.cell(row=i, column=1, value=k).font = HEAD
        ws.cell(row=i, column=2, value=v)
    row = 4 + len(facts) + 1
    ws.cell(row=row, column=1, value="By license").font = H2
    first = row + 1
    row = _table(ws, first, ["License", "Seats", "Calendar", "Studies", "Weeks in use", "Weeks overbooked",
                             "Weeks with more studies than seats", "Studies without effort"],
                 [[l["name"], l.get("seats"), l.get("calendar"), l.get("studies"), l.get("weeksInUse"),
                   l.get("overWeeks"), l.get("overlapWeeks"), l.get("noEffort")] for l in licenses])
    _widths(ws, [30, 10, 14, 10, 13, 17, 30, 20])
    if licenses:
        chart = BarChart()
        chart.type, chart.grouping, chart.title = "bar", "clustered", "Weeks over capacity by license"
        chart.y_axis.title, chart.height, chart.width = "Weeks", 7.5, 16
        values = Reference(ws, min_col=6, max_col=7, min_row=first, max_row=first + len(licenses))
        cats = Reference(ws, min_col=1, min_row=first + 1, max_row=first + len(licenses))
        chart.add_data(values, titles_from_data=True)
        chart.set_categories(cats)
        chart.series[0].graphicalProperties.solidFill = ORANGE
        if len(chart.series) > 1:
            chart.series[1].graphicalProperties.solidFill = AMBER
        ws.add_chart(chart, f"A{row + 1}")

    # ---- Weekly load: one stacked chart per license, effort within and above capacity
    wl = wb.create_sheet("Weekly load")
    wl["A1"] = "Planned effort per week, in working days"
    wl["A1"].font = H2
    col = 1
    anchor_row = 3
    for i, lic in enumerate(licenses):
        weekly = lic.get("weekly", [])
        if not weekly:
            continue
        wl.cell(row=2, column=col, value=lic["name"]).font = H2
        rows = []
        for w in weekly:
            days, cap = float(w.get("days") or 0), w.get("capacity")
            within = min(days, cap) if cap is not None else days
            above = max(0.0, days - cap) if cap is not None else 0.0
            rows.append([w["week"], round(within, 2), round(above, 2), cap, w.get("count", 0)])
        _table(wl, 3, ["Week of", "Within capacity", "Above capacity", "Capacity", "Studies"], rows, col=col)
        for j, wdt in enumerate([12, 15, 15, 10, 9]):
            wl.column_dimensions[get_column_letter(col + j)].width = wdt
        chart = BarChart()
        chart.type, chart.grouping, chart.overlap = "col", "stacked", 100
        chart.title = lic["name"]
        chart.y_axis.title, chart.height, chart.width = "Working days", 7, 18
        data_ref = Reference(wl, min_col=col + 1, max_col=col + 2, min_row=3, max_row=3 + len(rows))
        cats = Reference(wl, min_col=col, min_row=4, max_row=3 + len(rows))
        chart.add_data(data_ref, titles_from_data=True)
        chart.set_categories(cats)
        chart.series[0].graphicalProperties.solidFill = BLUE
        chart.series[1].graphicalProperties.solidFill = ORANGE
        sheet_charts = wb.create_sheet(_safe_title(f"Chart {i + 1} {lic['name']}"))
        sheet_charts["A1"] = f"{lic['name']}: {lic.get('seats') or 'unknown'} seat(s), {lic.get('calendar', '')}"
        sheet_charts["A1"].font = H2
        sheet_charts.add_chart(chart, "A3")
        col += 6
    if col == 1:
        wl["A3"] = "No planned studies in this period."

    # ---- Over capacity weeks
    oc = wb.create_sheet("Over capacity weeks")
    _table(oc, 1, ["Week of", "License", "Finding", "Planned days", "Capacity", "Studies"],
           [[r["week"], r["license"], r["finding"], r.get("days"), r.get("capacity"), r.get("studies")]
            for r in data.get("overCapacity", [])])
    _widths(oc, [12, 28, 24, 13, 10, 80])

    # ---- Waits recorded on the license board
    waits = data.get("waits") or {}
    wt = wb.create_sheet("Waits")
    wt["A1"] = f'Time lost waiting for licenses: {waits.get("totalHours", 0)} hours across {waits.get("count", 0)} waits'
    wt["A1"].font = H2
    wt["A2"] = "Time lost to the license shortage, recorded on the license board. Not a measure of anyone's performance."
    row = 4
    by_license = waits.get("byLicense", [])
    for title, key in (("By license", "byLicense"), ("By project", "byPump"), ("By engineer", "byEngineer")):
        wt.cell(row=row, column=1, value=title).font = H2
        start = row + 1
        row = _table(wt, start, ["Name", "Waits", "Hours lost"],
                     [[g["key"], g["count"], g["hours"]] for g in waits.get(key, [])]) + 1
        if key == "byLicense" and by_license:
            first_license_row = start
    _widths(wt, [34, 10, 12])
    if by_license:
        chart = BarChart()
        chart.type, chart.title, chart.height, chart.width = "bar", "Hours lost waiting, by license", 7, 16
        chart.add_data(Reference(wt, min_col=3, min_row=first_license_row, max_row=first_license_row + len(by_license)),
                       titles_from_data=True)
        chart.set_categories(Reference(wt, min_col=1, min_row=first_license_row + 1,
                                       max_row=first_license_row + len(by_license)))
        chart.series[0].graphicalProperties.solidFill = ORANGE
        chart.legend = None
        wt.add_chart(chart, "E4")

    # ---- Board log
    lg = wb.create_sheet("Board log")
    _table(lg, 1, ["When", "Engineer", "What happened", "License", "Pump", "Stage"],
           [[e.get("at"), e.get("engineer"), e.get("event"), e.get("license"), e.get("pump"), e.get("stage")]
            for e in data.get("events", [])])
    _widths(lg, [20, 22, 46, 28, 22, 26])

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
