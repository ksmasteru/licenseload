"""Writes sample_design_tracker.xlsx: a made-up design follow-up workbook to try the Designs import with.

Same layout as the team's tracker (title rows, group headers on row 4, column headers on row 5, then a Team and a
Settings sheet), so the import reads it as it would the real one. The 23 designs, the people and the dates are invented;
they are the same plan as the design pages demo (frontend/demo). Dates are relative to the report date.

    cd ingest && python tests/make_sample_design_tracker.py                 # report date today
    cd ingest && python tests/make_sample_design_tracker.py --today 2026-12-14
"""
from __future__ import annotations

import argparse
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import NamedTuple

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

OUT = Path(__file__).parent / "sample_design_tracker.xlsx"
WEIGHTS = {"CALC": 0.1, "D3": 0.3, "D2": 0.3, "REVIEW": 0.2, "MFG": 0.1}
PRODUCT_WEIGHTS = {"DESIGN": 0.7, "PM": 0.1, "RFQ": 0.1, "PROTO": 0.1}
STAGES = ["CALC", "D3", "D2", "REVIEW", "MFG", "PM", "RFQ", "PROTO"]


class Row(NamedTuple):
    code: str
    family: str
    model: str
    series: str
    lead: str
    co: str | None
    priority: str
    planned_start: int | None        # days from the report date
    planned_finish: int | None
    plan: tuple                      # planned start of Calculation, 3D, 2D, Review, Mfg Folder
    actual_start: int | None
    actual: tuple                    # actual start of Calculation, 3D, 2D, Review
    release: int | None              # release date, or the forecast finish while the design is not done
    proto_planned: int | None
    pct: tuple                       # Calculation, 3D, 2D, Review, Mfg Folder, PM approval, Foundry RFQ, Prototype & Test
    status: str                      # the tracker's DESIGN STATUS column
    comment: str | None
    next_action: str | None


ROWS = [
    Row('P-01', 'End-suction pump', 'OTC 65-32', 'OTC', 'Y. Amrani', None, 'High', -250, -138, (-250, -229, -194, -166, -152), -250, (-250, -230, -196, -168), -141, -28, (1, 1, 1, 1, 1, 1, 1, 0.4),
        'Completed', None, None),
    Row('V-02', 'Gate valve', 'GV DN150 PN16', 'GV', 'S. Bennani', None, 'Medium', -168, -96, (-168, -158, -137, -116, -106), -164, (-164, -154, -131, -108), -87, -36, (1, 1, 1, 1, 1, 1, 1, 0),
        'Completed', None, None),
    Row('P-03', 'End-suction pump', 'OTC 80-26', 'OTC', 'H. Tazi', 'Y. Amrani', 'High', -178, -66, (-178, -157, -122, -94, -80), -175, (-175, -153, -115, -85), -43, 44, (1, 1, 1, 1, 1, 1, 0.5, 0),
        'Completed', None, None),
    Row('V-04', 'Check valve', 'Swing check DN200 PN25', 'SC', 'N. Idrissi', None, 'Medium', -112, -40, (-112, -102, -81, -60, -50), -112, (-112, -103, -85, -64), -43, 20, (1, 1, 1, 1, 1, 1, 0.5, 0),
        'Completed', None, None),
    Row('V-05', 'Butterfly valve', 'BFV DN300 PN10', 'BFV', 'L. Berrada', None, 'Medium', -104, -32, (-104, -94, -73, -52, -42), -104, (-104, -94, -70, -42), -21, 28, (1, 1, 1, 1, 1, 1, 0, 0),
        'Completed', None, None),
    Row('P-06', 'Split-case pump', 'SPL 250-500', 'SPL', 'M. Alaoui', 'H. Tazi', 'High', -63, 70, (-63, -35, 7, 42, 56), -63, (-63, -43, -8, None), None, 180, (1, 1, 0.3, 0, 0, 0, 0, 0),
        'On track', None, 'Finish the volute 3D and send the casting model to the foundry methods team'),
    Row('P-07', 'End-suction pump', 'OTC 125-43', 'OTC', 'Y. Amrani', None, 'High', -120, -8, (-120, -99, -64, -36, -22), -120, (-120, -98, -51, -9), 28, 102, (1, 1, 1, 0.1, 0, 0, 0, 0),
        'Delayed', 'Blocked: Casing FEA above the stress limit at 1.5× test pressure. Hydraulics fine after the CFD runs (head 1% over target at BEP); only the casing is open.', 'Add a rib at the discharge flange and rerun the FEA before the review'),
    Row('P-08', 'Multistage pump', 'MSV 50-8', 'MSV', 'K. Ziani', None, 'Medium', -82, 44, (-82, -61, -19, 16, 30), -82, (-82, -55, None, None), 79, 154, (1, 0.75, 0, 0, 0, 0, 0, 0),
        'Delayed', None, 'Diffuser 3D, then stage stack-up'),
    Row('P-09', 'End-suction pump', 'OTC 200-43', 'OTC', 'O. El Fassi', 'M. Alaoui', 'High', -122, -10, (-122, -101, -66, -38, -24), -122, (-122, -99, -60, -25), 22, 100, (1, 1, 1, 0.55, 0, 0, 0, 0),
        'Delayed', 'Blocked: Waiting for the review committee slot on the 20th. Customer order depends on this release.', 'Present the review pack; drawings are ready'),
    Row('V-10', 'Globe valve', 'Globe DN100 PN40', 'GL', 'N. Idrissi', None, 'Medium', -38, 34, (-38, -28, -7, 14, 24), -38, (-38, -25, -11, None), None, 94, (1, 1, 0.3, 0, 0, 0, 0, 0),
        'On track', None, '2D general arrangement and parts list'),
    Row('V-11', 'Ball valve', 'Ball valve DN80 PN40', 'BV', 'L. Berrada', None, 'Low', -27, 45, (-27, -17, 4, 25, 35), -27, (-27, -14, None, None), None, 105, (1, 0.35, 0, 0, 0, 0, 0, 0),
        'At risk', None, 'Seat and stem 3D'),
    Row('V-12', 'Gate valve', 'GV DN300 PN25', 'GV', 'S. Bennani', 'L. Berrada', 'Medium', -57, 15, (-57, -47, -26, -5, 5), -57, (-57, -44, -9, None), 43, 75, (1, 1, 0.3, 0, 0, 0, 0, 0),
        'Delayed', None, 'Body and bonnet 3D'),
    Row('P-13', 'Vertical turbine pump', 'VTP 350', 'VTP', 'A. Lahlou', None, 'Medium', -66, 74, (-66, -38, 11, 46, 60), -66, (-66, -32, None, None), None, 184, (1, 0.45, 0, 0, 0, 0, 0, 0),
        'At risk', None, "Bowl 3D with the foundry's draft angles"),
    Row('P-14', 'End-suction pump', 'OTC 100-32', 'OTC', 'I. Kettani', None, 'Low', -130, -18, (-130, -109, -74, -46, -32), -130, (-130, -107, None, None), -11, 92, (1, 0.6, 0, 0, 0, 0, 0, 0),
        'Delayed', 'Paused while I. Kettani supports the OTC 200-43 customer order; forecast not revised since.', None),
    Row('V-15', 'Check valve', 'Dual-plate check DN250 PN16', 'DPC', 'H. Tazi', None, 'Medium', -46, 26, (-46, -36, -15, 6, 16), -46, (-46, -33, -5, None), None, 86, (1, 1, 0.05, 0, 0, 0, 0, 0),
        'At risk', None, 'Plate and spring 3D'),
    Row('P-16', 'End-suction pump', 'OTC 150-35', 'OTC', 'H. Tazi', 'O. El Fassi', 'High', -152, -40, (-152, -131, -96, -68, -54), -152, (-152, -131, -91, -41), 7, 70, (1, 1, 1, 1, 0.25, 0, 0, 0),
        'Delayed', 'Review actions closed; trim approved at 285 mm.', 'Manufacturing folder: machining drawings for the casing'),
    Row('P-17', 'Split-case pump', 'SPL 300-560', 'SPL', 'M. Alaoui', None, 'Medium', -24, 109, (-24, 4, 46, 81, 95), -24, (-24, None, None, None), None, 219, (0.55, 0, 0, 0, 0, 0, 0, 0),
        'On hold', 'Blocked: On hold until the customer confirms the order.', None),
    Row('V-18', 'Butterfly valve', 'BFV DN600 PN10', 'BFV', 'K. Ziani', None, 'Medium', 11, 83, (11, 21, 42, 63, 73), None, (None, None, None, None), None, 143, (0, 0, 0, 0, 0, 0, 0, 0),
        'Upcoming', None, None),
    Row('P-19', 'End-suction pump', 'OTC 250-43', 'OTC', 'A. Lahlou', 'Y. Amrani', 'Medium', 23, 135, (23, 44, 79, 107, 121), None, (None, None, None, None), None, 245, (0, 0, 0, 0, 0, 0, 0, 0),
        'Upcoming', None, None),
    Row('V-20', 'Gate valve', 'Knife gate DN200 PN10', 'KG', 'L. Berrada', None, 'Low', None, None, (None, None, None, None, None), None, (None, None, None, None), None, None, (0, 0, 0, 0, 0, 0, 0, 0),
        'Not planned', None, None),
    Row('P-21', 'Multistage pump', 'MSV 80-6', 'MSV', 'O. El Fassi', None, 'Medium', -29, 97, (-29, -8, 34, 69, 83), -29, (-29, -9, None, None), None, 207, (1, 0.3, 0, 0, 0, 0, 0, 0),
        'On track', None, 'Hydraulic selection of the first stage'),
    Row('P-22', 'End-suction pump', 'OTC 50-35', 'OTC', 'Y. Amrani', None, 'Medium', -62, 21, (-62, -48, -20, 1, 11), -62, (-62, -49, -7, None), 31, 131, (1, 1, 0.25, 0, 0, 0, 0, 0),
        'Delayed', None, '2D drawings of the casing'),
    Row('V-23', 'Globe valve', 'Globe DN50 PN63', 'GL', 'S. Bennani', None, 'Low', -24, 38, (None, -24, -3, 18, 28), -24, (None, -24, -4, None), None, 98, ('NA', 1, 0.05, 0, 0, 0, 0, 0),
        'On track', 'No calculation: scaled from the DN100 PN40 design.', None),
]

TEAM = [("E-01", "R. Chraibi", "Design lead (manager)"), ("E-02", "Y. Amrani", "Design engineer"),
        ("E-03", "S. Bennani", "Design engineer"), ("E-04", "H. Tazi", "Design engineer"), ("E-05", "N. Idrissi", "Design engineer"),
        ("E-06", "M. Alaoui", "Design engineer"), ("E-07", "O. El Fassi", "Design engineer"), ("E-08", "L. Berrada", "Design engineer"),
        ("E-09", "K. Ziani", "Design engineer"), ("E-10", "A. Lahlou", "Design engineer"), ("E-11", "I. Kettani", "Design engineer")]

HEADERS = ["ID", "Family", "Product / Model", "Series", "Design Lead", "Co-Designer",
           "Planned Design Start", "Planned Design Finish", "Calculation & Simulation", "3D Design", "2D Design",
           "Design Review", "Mfg Folder",
           "Actual Design\nStart", "Actual Calculation & Simulation", "Actual 3D Design", "Actual 2D Design",
           "Actual Design Review", "Actual Design/MFG Folder release Date", "Prototype Test Date Planned",
           "Prototype Test Date Actual",
           "Calculation & Simulation", "3D Design", "2D Design", "Design Review", "Mfg Folder", "PM Approval",
           "Foundry RFQ", "Prototype & Test",
           "Overall Design\nProgress", "Overall Product Status", "DESIGN STATUS", "Blockers / Comments", "Priority", "Next Action"]
GROUPS = [(7, 13, "Planned dates (stage start)"), (14, 21, "Actual dates"), (22, 29, "Progress"), (30, 32, "Status")]
STATUS_FILL = {"Completed": "D9EAD3", "On track": "D7E5F1", "At risk": "FFF2CC", "Delayed": "F8D3C4", "On hold": "E4EAEE",
               "Upcoming": "FFFFFF", "Not planned": "FFFFFF"}
DATE_COLS = set(range(7, 22))
PCT_COLS = set(range(22, 32))


def build(today: date) -> Workbook:
    day = lambda k: None if k is None else datetime.combine(today + timedelta(days=k), datetime.min.time())
    wb = Workbook()
    ws = wb.active
    ws.title = "2026 DesignTracker"
    ws["A1"] = "DESIGN PROJECT TRACKER"
    ws["A1"].font = Font(bold=True, size=16)
    ws["A2"] = f"Valve and pump designs · report date {today:%d %b %Y} · sample with made-up designs, people and dates"
    ws["A2"].font = Font(italic=True, color="5A6872")

    thin = Side(style="thin", color="9FB0BB")
    head_fill = PatternFill("solid", fgColor="1E5E96")
    for first, last, label in GROUPS:
        ws.merge_cells(start_row=4, start_column=first, end_row=4, end_column=last)
        c = ws.cell(4, first, label)
        c.font = Font(bold=True, color="1E5E96")
        c.alignment = Alignment(horizontal="center")
    for i, h in enumerate(HEADERS, start=1):
        c = ws.cell(5, i, h)
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = head_fill
        c.alignment = Alignment(wrap_text=True, vertical="center", horizontal="center")
        c.border = Border(bottom=thin)
    ws.row_dimensions[5].height = 46

    for r, x in enumerate(ROWS, start=6):
        pct = [p for p in x.pct]
        applicable = [(WEIGHTS[s], p) for s, p in zip(STAGES[:5], pct[:5]) if p != "NA"]
        design = sum(w * p for w, p in applicable) / sum(w for w, _ in applicable)
        product = PRODUCT_WEIGHTS["DESIGN"] * design + sum(PRODUCT_WEIGHTS[s] * p for s, p in zip(STAGES[5:], pct[5:]))
        values = [x.code, x.family, x.model, x.series, x.lead, x.co or "NA", day(x.planned_start), day(x.planned_finish),
                  *[day(k) for k in x.plan], day(x.actual_start), *[day(k) for k in x.actual], day(x.release),
                  day(x.proto_planned), None, *pct, round(design, 4), round(product, 4), x.status, x.comment, x.priority,
                  x.next_action]
        for c, v in enumerate(values, start=1):
            cell = ws.cell(r, c, v)
            if c in DATE_COLS and v is not None:
                cell.number_format = "dd-mmm-yy"
            elif c in PCT_COLS and isinstance(v, (int, float)):
                cell.number_format = "0%"
            if c in PCT_COLS or c in DATE_COLS:
                cell.alignment = Alignment(horizontal="center")
        ws.cell(r, 32).fill = PatternFill("solid", fgColor=STATUS_FILL[x.status])

    widths = {1: 7, 2: 20, 3: 26, 4: 7, 5: 12, 6: 12, 33: 60, 34: 9, 35: 52}
    for c in range(1, len(HEADERS) + 1):
        ws.column_dimensions[get_column_letter(c)].width = widths.get(c, 12)
    ws.freeze_panes = "D6"

    team = wb.create_sheet("Team")
    team["B2"] = "Design team"
    team["B2"].font = Font(bold=True, size=13)
    for c, h in enumerate(["Code", "Name", "Role"], start=2):
        team.cell(4, c, h).font = Font(bold=True)
    for r, (code, name, role) in enumerate(TEAM, start=5):
        for c, v in enumerate((code, name, role), start=2):
            team.cell(r, c, v)
    for col, w in (("B", 8), ("C", 16), ("D", 24)):
        team.column_dimensions[col].width = w

    st = wb.create_sheet("Settings")
    st["B2"] = "Settings"
    st["B2"].font = Font(bold=True, size=13)
    settings = [
        ("Report date (status is calculated at this date)", datetime.combine(today, datetime.min.time())),
        ("At-risk threshold: progress behind plan by", 0.1),
        ("Delayed threshold: progress behind plan by", 0.25),
        ("Slip tolerance vs baseline finish (days)", 5),
        ("Stale update warning (days without update)", 14),
        (None, None),
        ("Design stage weights", None),
        ("Calculation & Simulation", WEIGHTS["CALC"]), ("3D Design", WEIGHTS["D3"]), ("2D Design", WEIGHTS["D2"]),
        ("Design Review", WEIGHTS["REVIEW"]), ("Mfg Folder", WEIGHTS["MFG"]),
        (None, None),
        ("Product status weights", None),
        ("Overall Design Progress", PRODUCT_WEIGHTS["DESIGN"]), ("PM Approval", PRODUCT_WEIGHTS["PM"]),
        ("Foundry RFQ", PRODUCT_WEIGHTS["RFQ"]), ("Prototype & Test", PRODUCT_WEIGHTS["PROTO"]),
    ]
    for r, (label, value) in enumerate(settings, start=4):
        if label:
            st.cell(r, 2, label).font = Font(bold=value is None)
        if value is not None:
            c = st.cell(r, 3, value)
            c.number_format = "dd-mmm-yy" if isinstance(value, datetime) else "0%" if isinstance(value, float) else "0"
    st.column_dimensions["B"].width = 48
    st.column_dimensions["C"].width = 12
    return wb


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--today", type=date.fromisoformat, default=date.today(), help="report date (default: today)")
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    build(args.today).save(args.out)
    print(f"Wrote {args.out} ({len(ROWS)} designs, report date {args.today})")


if __name__ == "__main__":
    main()
