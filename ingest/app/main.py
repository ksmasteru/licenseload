"""Ingest service: reads planning workbooks and builds Excel reports.

Stateless. The backend sends the file on every call and stores the results.
"""
from __future__ import annotations

import json
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import Response

from . import excel, tracker
from .design_report import build_designs_report
from .report import build_capacity_report

MAX_BYTES = 20 * 1024 * 1024
ALLOWED = (".xlsx", ".xlsm", ".xls", ".csv")

app = FastAPI(title="LicenseLoad ingest", version="1.0.0")


async def _read(file: UploadFile) -> bytes:
    name = (file.filename or "").lower()
    if not name.endswith(ALLOWED):
        raise HTTPException(415, "Upload an Excel file (.xlsx, .xls) or a CSV file.")
    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "The file is larger than 20 MB.")
    if not data:
        raise HTTPException(400, "The file is empty.")
    return data


def _loads(value: str, default: Any, what: str) -> Any:
    if not value:
        return default
    try:
        return json.loads(value)
    except json.JSONDecodeError as e:
        raise HTTPException(400, f"{what} is not valid JSON.") from e


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/parse")
async def parse(file: UploadFile = File(...), sheet: str | None = Form(None),
                header_row: int | None = Form(None)) -> dict[str, Any]:
    """Describe every sheet. With sheet and header_row, re-read that one sheet from the given header row."""
    data = await _read(file)
    try:
        result = excel.parse_file(data, file.filename or "upload.xlsx")
        if sheet is not None and header_row is not None:
            sheets = excel.read_workbook(data, file.filename or "upload.xlsx")
            target = next((s for s in sheets if s.name == sheet), None)
            if target is None or header_row < 0 or header_row >= len(target.raw):
                raise HTTPException(400, "That sheet or header row is not in the file.")
            for i, s in enumerate(result["sheets"]):
                if s["name"] == sheet:
                    result["sheets"][i] = excel.describe(target, header_row)
                    result["bestSheet"] = i
    except HTTPException:
        raise
    except Exception as e:  # unreadable or corrupt file
        raise HTTPException(422, "This file could not be read as a spreadsheet.") from e
    if not result["sheets"]:
        raise HTTPException(422, "The file has no sheet with data.")
    return result


@app.post("/normalize")
async def normalize(
    file: UploadFile = File(...),
    sheet: str = Form(...),
    header_row: int = Form(...),
    mapping: str = Form(...),
    licenses: str = Form("[]"),
    team: str = Form("{}"),
    pumps: str = Form("{}"),
    hours_per_day: float = Form(8.0),
) -> dict[str, Any]:
    data = await _read(file)
    try:
        sheets = excel.read_workbook(data, file.filename or "upload.xlsx")
    except Exception as e:
        raise HTTPException(422, "This file could not be read as a spreadsheet.") from e
    target = next((s for s in sheets if s.name == sheet), None)
    if target is None:
        raise HTTPException(400, f"The file has no sheet named {sheet}.")
    if header_row < 0 or header_row >= len(target.raw):
        raise HTTPException(400, "The header row is outside the sheet.")
    m = _loads(mapping, {}, "mapping")
    ctx = excel.Context(licenses=_loads(licenses, [], "licenses"), team=_loads(team, {}, "team"),
                        pumps=_loads(pumps, {}, "pumps"), hours_per_day=hours_per_day)
    result = excel.normalize(target, header_row, m, ctx)
    result["sha256"] = excel.sha256_of(data)
    return result


@app.post("/tracker/parse")
async def parse_tracker(file: UploadFile = File(...)) -> dict[str, Any]:
    """Read a design follow-up workbook: one row per design, with stage progress and dates."""
    data = await _read(file)
    try:
        return tracker.read_tracker(data, file.filename or "tracker.xlsx")
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    except Exception as e:  # unreadable or corrupt file
        raise HTTPException(422, "This file could not be read as a spreadsheet.") from e


@app.post("/report/designs")
def designs_report(body: dict[str, Any]) -> Response:
    content = build_designs_report(body)
    return Response(content, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


@app.post("/report/capacity")
def capacity_report(body: dict[str, Any]) -> Response:
    content = build_capacity_report(body)
    return Response(content, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
