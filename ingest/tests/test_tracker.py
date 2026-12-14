import io
from datetime import date, datetime

from fastapi.testclient import TestClient
from openpyxl import Workbook, load_workbook

from app import tracker
from app.main import app

client = TestClient(app)

# Same layout as the design follow-up workbook: title rows, group headers on row 4, column headers on row 5.
HEADERS = ["ID", "Family", "Product / Model", "Series", "Design Lead", "Co-Designer",
           "Planned Design Start", "Planned Design Finish", "Calculation & Simulation", "3D Design", "2D Design",
           "Design Review", "Mfg Folder",
           "Actual Design\nStart", "Actual Calculation & Simulation", "Actual 3D Design", "Actual 2D Design",
           "Actual Design Review", "Actual Design/MFG Folder release Date", "Prototype Test Date Planned",
           "Prototype Test Date Actual",
           "Calculation & Simulation", "3D Design", "2D Design", "Design Review", "Mfg Folder", "PM Approval",
           "Foundry RFQ", "Prototype & Test",
           "Overall Design\nProgress", "Overall Product Status", "DESIGN STATUS", "Blockers / Comments"]


def d(s: str) -> datetime:
    return datetime.fromisoformat(s)


def row(code, model, lead, ps, pf, start=None, release=None, pct=(0, 0, 0, 0, 0), plan=(None,) * 5, actual=(None,) * 4,
        comment=None):
    return ([code, "Family", model, "S", lead, "NA", d(ps), d(pf), *[d(x) if x else None for x in plan],
             d(start) if start else None, *[d(x) if x else None for x in actual], d(release) if release else None, None, None,
             *pct, 0, 0, 0, None, None, None, comment])


def workbook(rows) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "2026 DesignTracker"
    ws["A1"] = "DESIGN PROJECT TRACKER"
    ws["G4"] = "Planned Date"
    for i, h in enumerate(HEADERS, start=1):
        ws.cell(row=5, column=i, value=h)
    for r, values in enumerate(rows, start=6):
        for c, v in enumerate(values, start=1):
            ws.cell(row=r, column=c, value=v)
    team = wb.create_sheet("Team")
    team["C4"] = "Name"
    for i, n in enumerate(["ENG A", "ENG B", "NA"], start=5):
        team.cell(row=i, column=3, value=n)
    settings = wb.create_sheet("Settings")
    for r, (label, value) in enumerate([("Report date (status is calculated at this date)", datetime(2026, 10, 13)),
                                        ("At-risk threshold: progress behind plan by", 0.1),
                                        ("Delayed threshold: progress behind plan by", 0.25),
                                        ("Slip tolerance vs baseline finish (days)", 5),
                                        ("Calculation & Simulation", 0.1), ("3D Design", 0.3), ("2D Design", 0.3),
                                        ("Design Review", 0.2), ("Mfg Folder", 0.1)], start=4):
        settings.cell(row=r, column=2, value=label)
        settings.cell(row=r, column=3, value=value)
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


SAMPLE = workbook([
    row("V-01", "PGV DN 200", "ENG A", "2026-04-27", "2026-06-18", start="2026-04-27", release="2026-07-10",
        pct=(1, 1, 1, 1, 1), plan=("2026-04-27", "2026-04-27", "2026-05-27", "2026-06-18", "2026-06-18")),
    row("P-01", "PHH 10x12", "ENG B", "2025-04-01", "2026-07-03", start="2025-04-01", pct=(1, 1, 1, 0.8, 0),
        actual=("2025-04-01", "2025-11-13", "2026-04-09", None), comment="Validation ongoing."),
    row("P-02", "OTS 8x6", "ENG A", "2026-09-01", "2026-12-30", start="2026-09-01", release="2026-11-10",
        pct=(None, 0.3, 0, 0, 0)),
    row("P-02", "Duplicate", "ENG A", "2026-09-01", "2026-12-30"),
])


def test_reads_stages_by_position_and_dates():
    r = tracker.read_tracker(SAMPLE, "t.xlsx", today=date(2026, 12, 11))
    assert r["sheet"] == "2026 DesignTracker" and r["headerRow"] == 5
    assert [x["code"] for x in r["designs"]] == ["V-01", "P-01", "P-02"]
    v, p1, p2 = r["designs"]
    assert v["actualFinish"] == "2026-07-10" and v["forecastFinish"] is None
    assert v["planStages"]["D2"] == "2026-05-27" and v["planStages"]["MFG"] == "2026-06-18"
    assert p1["pct"]["REVIEW"] == 0.8 and p1["pct"]["MFG"] == 0
    assert p1["actualStages"]["D2"] == "2026-04-09" and p1["comment"] == "Validation ongoing."


def test_blank_stage_is_not_applicable_and_unfinished_release_is_a_forecast():
    r = tracker.read_tracker(SAMPLE, "t.xlsx", today=date(2026, 12, 11))
    p2 = r["designs"][2]
    assert p2["pct"]["CALC"] == "NA"
    assert p2["forecastFinish"] == "2026-11-10" and p2["actualFinish"] is None
    texts = " ".join(i["text"] for i in r["issues"])
    assert "P-02 appears twice" in texts
    assert "read as their forecast finish" in texts and "not applicable" in texts


def test_team_and_settings_sheets():
    r = tracker.read_tracker(SAMPLE, "t.xlsx", today=date(2026, 12, 11))
    assert r["team"] == ["ENG A", "ENG B"]
    s = r["settings"]
    assert s["weights"] == {"CALC": 0.1, "D3": 0.3, "D2": 0.3, "REVIEW": 0.2, "MFG": 0.1}
    assert s["atRisk"] == 0.1 and s["delayed"] == 0.25 and s["slipToleranceDays"] == 5
    assert r["asOf"] == "2026-10-13"
    assert tracker.read_tracker(SAMPLE, "t.xlsx", today=date(2026, 10, 1))["asOf"] is None  # a future report date is ignored


def test_tracker_endpoint_rejects_other_workbooks():
    wb = Workbook()
    wb.active["A1"] = "Pump"
    out = io.BytesIO()
    wb.save(out)
    r = client.post("/tracker/parse", files={"file": ("plan.xlsx", out.getvalue(), "application/octet-stream")})
    assert r.status_code == 422 and "design tracker" in r.json()["detail"]
    ok = client.post("/tracker/parse", files={"file": ("tracker.xlsx", SAMPLE, "application/octet-stream")})
    assert ok.status_code == 200 and len(ok.json()["designs"]) == 3


def test_designs_report_has_sheets():
    body = {"title": "Design follow-up", "headline": "2 designs late", "generatedAt": "2026-12-11",
            "timeLost": [{"reason": "Waiting for design review", "group": "Reviews & approvals", "occurrences": 2,
                          "days": 40.5, "avgDays": 20.25, "designs": 2}],
            "stages": [{"stage": "Design Review", "open": 3, "overdue": 2, "daysOverdue": 120, "avgDaysInStage": 30.0}],
            "designs": [{"code": "P-01", "health": "Delayed", "progress": 0.86}],
            "people": [{"name": "ENG A", "active": 2, "coActive": 0, "late": 1, "released": 1, "releasedOnTime": 1,
                        "blockedDays": 3.0}],
            "events": [{"at": "2026-12-01 09:00", "code": "P-01", "type": "Blocked", "reason": "Waiting for design review"}]}
    r = client.post("/report/designs", json=body)
    assert r.status_code == 200
    wb = load_workbook(io.BytesIO(r.content))
    assert wb.sheetnames == ["Summary", "Designs", "People", "History"]
    assert wb["Designs"]["A2"].value == "P-01"
