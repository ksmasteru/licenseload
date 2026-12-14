"""sample_design_tracker.xlsx, the made-up tracker for trying the Designs import, reads the way the import expects."""
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient

from app import tracker
from app.main import app
from tests.make_sample_design_tracker import build

SAMPLE = Path(__file__).parent / "sample_design_tracker.xlsx"
REPORT_DATE = date(2026, 12, 14)  # the report date the committed sample was generated with
client = TestClient(app)


def read(data: bytes | None = None):
    return tracker.read_tracker(data or SAMPLE.read_bytes(), SAMPLE.name, today=REPORT_DATE)


def test_reads_every_design_with_its_team_and_settings():
    r = read()
    assert r["sheet"] == "2026 DesignTracker" and r["headerRow"] == 5
    assert len(r["designs"]) == 23 and len(r["team"]) == 11
    assert r["settings"]["weights"] == {"CALC": 0.1, "D3": 0.3, "D2": 0.3, "REVIEW": 0.2, "MFG": 0.1}
    assert r["settings"]["staleDays"] == 14 and r["asOf"] == "2026-12-14"


def test_only_note_is_the_forecast_in_the_release_column():
    issues = [i["text"] for i in read()["issues"]]
    assert len(issues) == 1 and "read as their forecast finish" in issues[0]


def test_rows_cover_released_open_blocked_and_not_applicable():
    by_code = {d["code"]: d for d in read()["designs"]}
    assert sum(1 for d in by_code.values() if d["actualFinish"]) == 5
    assert by_code["V-23"]["pct"]["CALC"] == "NA"
    assert by_code["P-09"]["forecastFinish"] and by_code["P-09"]["comment"].startswith("Blocked:")
    assert by_code["V-20"]["plannedStart"] is None  # not planned yet
    for d in by_code.values():
        assert d["lead"] in read()["team"]
        planned = [x for x in d["planStages"].values() if x]
        assert planned == sorted(planned)


def test_import_endpoint_accepts_it():
    r = client.post("/tracker/parse", files={"file": (SAMPLE.name, SAMPLE.read_bytes(), "application/octet-stream")})
    assert r.status_code == 200 and len(r.json()["designs"]) == 23


def test_generator_still_produces_the_committed_sample(tmp_path):
    out = tmp_path / "again.xlsx"
    build(REPORT_DATE).save(out)
    again, committed = read(out.read_bytes()), read()
    assert again["designs"] == committed["designs"] and again["settings"] == committed["settings"]
