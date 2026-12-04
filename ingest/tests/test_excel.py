from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient
from openpyxl import load_workbook
import io

from app import excel
from app.main import app

SAMPLE = Path(__file__).parent / "sample_planning.xlsx"
LICENSES = [{"code": "RES-01", "name": "CFX / BladeGen"}, {"code": "RES-02", "name": "SolidWorks Flow Simulation"},
            {"code": "RES-03", "name": "Fluent desktop"}, {"code": "RES-04", "name": "Fluent HPC"}]
client = TestClient(app)


def test_guess_mapping_french_and_english():
    fr = excel.guess_mapping(["N°", "Pompe", "Type d'étude", "Ingénieur", "Logiciel", "Date début", "Date fin", "Durée"])
    assert fr == {"id": 0, "pump": 1, "category": 2, "engineer": 3, "license": 4, "start": 5, "finish": 6, "effort": 7}
    en = excel.guess_mapping(["Task ID", "Pump model", "Engineer", "Software", "Start", "End", "Hours", "Comment"])
    assert en["license"] == 3 and en["effort"] == 6 and "Comment" not in en


def test_parse_dates_day_first():
    assert excel.parse_date("12/01/2026") == date(2026, 1, 12)
    assert excel.parse_date("05/13/2026") == date(2026, 5, 13)
    assert excel.parse_date(46034) == date(2026, 1, 12)
    assert excel.parse_date("abc") is None


def test_effort_units():
    assert excel.parse_effort("4,5 j") == (4.5, "days")
    assert excel.parse_effort("36 h") == (36.0, "hours")


def test_parse_endpoint_finds_planning_sheet_and_header_row():
    with SAMPLE.open("rb") as f:
        r = client.post("/parse", files={"file": ("planning.xlsx", f, "application/octet-stream")})
    assert r.status_code == 200, r.text
    body = r.json()
    best = body["sheets"][body["bestSheet"]]
    assert best["name"] == "Planning" and best["headerRow"] == 2 and best["rowCount"] == 12
    assert {"start", "license", "engineer", "effort"} <= set(best["mapping"])
    assert len(body["sha256"]) == 64


def test_normalize_endpoint_builds_studies():
    parsed = excel.parse_file(SAMPLE.read_bytes(), "planning.xlsx")
    sheet = parsed["sheets"][parsed["bestSheet"]]
    import json
    with SAMPLE.open("rb") as f:
        r = client.post("/normalize", files={"file": ("planning.xlsx", f, "application/octet-stream")},
                        data={"sheet": sheet["name"], "header_row": str(sheet["headerRow"]),
                              "mapping": json.dumps(sheet["mapping"]), "licenses": json.dumps(LICENSES),
                              "team": json.dumps({"E-001": "A. OUZIZI"}), "pumps": json.dumps({"P-064": "PHX 900"})})
    assert r.status_code == 200, r.text
    body = r.json()
    assert len(body["studies"]) == 12
    first = body["studies"][0]
    assert first["ref"] == "A-001" and first["licenses"] == ["RES-01"] and first["start"] == "2026-01-12"
    assert first["pumpId"] == "P-064" and first["effortDays"] == 4
    assert "Commentaire" in body["extraHeaders"] and body["issueCounts"]["No effort"] == 4
    assert body["unknownLicenses"] == []


def test_report_builds_workbook_with_charts():
    payload = {"title": "License capacity report", "period": {"from": "2026-01-12", "to": "2026-01-25"},
               "licenses": [{"name": "CFX / BladeGen", "seats": 1, "calendar": "Office hours", "studies": 2,
                             "weeksInUse": 2, "overWeeks": 1, "overlapWeeks": 0, "noEffort": 0,
                             "weekly": [{"week": "2026-01-12", "days": 2, "capacity": 5, "count": 1},
                                        {"week": "2026-01-19", "days": 6, "capacity": 5, "count": 2}]}],
               "overCapacity": [{"week": "2026-01-19", "license": "CFX / BladeGen", "finding": "Overbooked",
                                 "days": 6, "capacity": 5, "studies": "A-001, A-002"}],
               "waits": {"totalHours": 2.5, "count": 1, "byLicense": [{"key": "Fluent desktop", "count": 1, "hours": 2.5}],
                         "byPump": [], "byEngineer": []},
               "events": [{"at": "2026-01-19 10:00", "engineer": "A", "event": "Took the license"}]}
    r = client.post("/report/capacity", json=payload)
    assert r.status_code == 200
    wb = load_workbook(io.BytesIO(r.content))
    assert "Summary" in wb.sheetnames and "Waits" in wb.sheetnames
    import zipfile
    charts = [n for n in zipfile.ZipFile(io.BytesIO(r.content)).namelist() if n.startswith("xl/charts/")]
    assert len(charts) >= 3  # summary, weekly load and waits charts


def test_rejects_wrong_file_type():
    r = client.post("/parse", files={"file": ("notes.txt", b"hello", "text/plain")})
    assert r.status_code == 415


def test_parse_with_explicit_header_row():
    with SAMPLE.open("rb") as f:
        r = client.post("/parse", files={"file": ("planning.xlsx", f, "application/octet-stream")},
                        data={"sheet": "Planning", "header_row": "0"})
    assert r.status_code == 200
    s = r.json()["sheets"][r.json()["bestSheet"]]
    assert s["headerRow"] == 0 and s["name"] == "Planning"
