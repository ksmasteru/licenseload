"""Reading messy planning workbooks.

Finds the header row, guesses which column holds which field (French or
English headers), and turns rows into normalised studies. Nothing here is
tied to one workbook layout: a person always confirms the column mapping
before an import is saved.
"""
from __future__ import annotations

import csv
import hashlib
import io
import math
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any

FIELDS: list[dict[str, Any]] = [
    {"key": "id", "label": "Study ID", "need": "optional",
     "syn": ["id", "activity id", "study id", "task id", "ref", "reference etude", "n", "no", "num", "numero"]},
    {"key": "pump", "label": "Pump", "need": "recommended",
     "syn": ["pump", "pompe", "pump id", "pump model", "model", "modele", "product", "produit", "project", "projet"]},
    {"key": "label", "label": "Study name", "need": "optional",
     "syn": ["study", "etude", "activity", "activite", "task", "tache", "label", "libelle",
             "designation", "title", "titre", "intitule"]},
    {"key": "description", "label": "Description", "need": "optional",
     "syn": ["description", "note", "notes", "remark", "remarque", "comment", "commentaire",
             "detail", "details", "observation", "summary", "resume"]},
    {"key": "category", "label": "Study type", "need": "optional",
     "syn": ["category", "categorie", "type", "study type", "type etude", "type d etude", "stage", "etape",
             "phase", "discipline"]},
    {"key": "engineer", "label": "Engineer", "need": "team",
     "syn": ["engineer", "ingenieur", "owner", "responsable", "assignee", "assigned to", "lead", "charge d etude",
             "charge d affaire", "personne", "person", "user", "utilisateur", "collaborateur"]},
    {"key": "license", "label": "License or software", "need": "optional",
     "syn": ["license", "licence", "software", "logiciel", "tool", "outil", "resource", "ressource",
             "resource id", "solver", "solveur"]},
    {"key": "start", "label": "Start date", "need": "optional",
     "syn": ["start", "start date", "debut", "date debut", "date de debut", "begin", "from", "du",
             "planned start", "debut prevu"]},
    {"key": "finish", "label": "Finish date", "need": "recommended",
     "syn": ["finish", "finish date", "end", "end date", "fin", "date fin", "date de fin", "to", "au",
             "planned finish", "fin prevue"]},
    {"key": "effort", "label": "Effort", "need": "recommended",
     "syn": ["effort", "duration", "duree", "charge", "workload", "estimate", "estimation", "jours", "days",
             "heures", "hours"]},
    {"key": "unit", "label": "Effort unit", "need": "optional", "syn": ["unit", "unite", "effort unit", "unite effort"]},
    {"key": "priority", "label": "Priority", "need": "optional",
     "syn": ["priority", "priorite", "priorite", "urgency", "urgence", "severity", "severite",
             "importance", "level", "niveau", "criticality", "criticalite"]},
    {"key": "status", "label": "Status", "need": "optional", "syn": ["status", "statut", "etat", "state", "avancement"]},
    {"key": "due", "label": "Due date", "need": "optional",
     "syn": ["due", "due date", "deadline", "echeance", "date limite", "date d echeance", "target date",
             "livraison", "date livraison"]},
]
FIELD_KEYS = [f["key"] for f in FIELDS]


def norm(value: Any) -> str:
    text = unicodedata.normalize("NFD", "" if value is None else str(value))
    text = "".join(c for c in text if unicodedata.category(c) != "Mn").lower()
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def tokens(value: Any) -> list[str]:
    return [t[:-1] if len(t) > 4 and t.endswith("s") else t for t in norm(value).split()]


def is_blank(v: Any) -> bool:
    return v is None or (isinstance(v, float) and math.isnan(v)) or (isinstance(v, str) and not v.strip())


def header_score(header: Any, f: dict[str, Any]) -> int:
    h = norm(header)
    if not h:
        return 0
    ht = tokens(header)
    best = 0
    for syn in f["syn"]:
        st = tokens(syn)
        if h == norm(syn):
            best = max(best, 100)
        elif len(st) > 1 and all(t in ht for t in st):
            best = max(best, 60 + len(st))
        elif len(st) == 1 and len(st[0]) >= 4 and st[0] in ht:
            best = max(best, 40)
    return best


def guess_mapping(headers: list[str]) -> dict[str, int]:
    """Give each field at most one column and each column at most one field, best matches first."""
    cands = [(header_score(h, f), col, f["key"]) for col, h in enumerate(headers) for f in FIELDS]
    cands = sorted((c for c in cands if c[0] > 0), key=lambda c: (-c[0], c[1]))
    mapping: dict[str, int] = {}
    used: set[int] = set()
    for _, col, key in cands:
        if key in mapping or col in used:
            continue
        mapping[key] = col
        used.add(col)
    return mapping


def mapping_score(m: dict[str, int]) -> int:
    weights = {"start": 4, "license": 3, "engineer": 3, "finish": 1, "effort": 1, "pump": 1}
    return sum(w for k, w in weights.items() if k in m)


def detect_header_row(rows: list[list[Any]]) -> int:
    """The row within the first 15 that looks most like column names."""
    best_row, best_score = 0, -math.inf
    for r, row in enumerate(rows[:15]):
        filled = [v for v in row if not is_blank(v)]
        if len(filled) < 2:
            continue
        score = 0
        for v in filled:
            score += 1 if isinstance(v, str) and not re.fullmatch(r"[\d\s.,/:-]+", v) else -1
            if any(header_score(v, f) > 0 for f in FIELDS):
                score += 3
        if score > best_score:
            best_row, best_score = r, score
    return best_row


def clean_headers(row: list[Any], width: int) -> list[str]:
    seen: dict[str, int] = {}
    out = []
    for c in range(width):
        v = row[c] if c < len(row) else None
        h = f"Column {c + 1}" if is_blank(v) else re.sub(r"\s+", " ", str(v).strip())
        k = norm(h) or f"column {c + 1}"
        if k in seen:
            seen[k] += 1
            h = f"{h} ({seen[k]})"
        else:
            seen[k] = 1
        out.append(h)
    return out


def signature_of(headers: list[str]) -> str:
    """Same set of column names in any order gives the same signature, so a saved mapping can be reused."""
    return "|".join(sorted(n for n in (norm(h) for h in headers) if n))


# ------------------------------------------------------------------ values
def _valid(y: int, m: int, d: int) -> date | None:
    if not (1990 <= y <= 2100):
        return None
    try:
        return date(y, m, d)
    except ValueError:
        return None


def parse_date(v: Any) -> date | None:
    if is_blank(v):
        return None
    if isinstance(v, datetime):
        return v.date()
    if isinstance(v, date):
        return v
    if isinstance(v, (int, float)):
        if 25000 <= v <= 75000:  # Excel day numbers between 1968 and 2105
            return date(1899, 12, 30) + timedelta(days=int(v))
        return None
    s = str(v).strip()
    m = re.match(r"^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})", s)
    if m:
        return _valid(int(m[1]), int(m[2]), int(m[3]))
    m = re.match(r"^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})", s)
    if m:
        y = int(m[3]) + (2000 if len(m[3]) == 2 else 0)
        # Day first, as written in Morocco and France; month first only when day first is impossible
        return _valid(y, int(m[2]), int(m[1])) or _valid(y, int(m[1]), int(m[2]))
    if re.fullmatch(r"\d{5}(\.\d+)?", s):
        return parse_date(float(s))
    return None


def unit_of(text: Any) -> str | None:
    t = tokens(text)
    if any(x in ("h", "hr", "hrs", "hour", "heure") for x in t):
        return "hours"
    if any(x in ("w", "wk", "week", "sem", "semaine") for x in t):
        return "weeks"
    if any(x in ("d", "j", "day", "jour", "jr", "jrs") for x in t):
        return "days"
    return None


def parse_effort(v: Any) -> tuple[float | None, str | None]:
    if is_blank(v):
        return None, None
    if isinstance(v, (int, float)):
        return (float(v) if math.isfinite(v) else None), None
    s = str(v).strip()
    m = re.search(r"-?\d+(?:[.,]\d+)?", s)
    if not m:
        return None, None
    return float(m[0].replace(",", ".")), unit_of(s.replace(m[0], " "))


# ------------------------------------------------------------------ licenses
LICENSE_HINTS = [
    (lambda t: "hpc" in t and "fluent" in t, "RES-04"),
    (lambda t: "fluent" in t, "RES-03"),
    (lambda t: "cfx" in t or "bladegen" in t or "blade gen" in t, "RES-01"),
    (lambda t: "solidwork" in t or "flow sim" in t, "RES-02"),
]


def match_license(text: str, licenses: list[dict[str, str]]) -> str | None:
    t = norm(text)
    if not t:
        return None
    for lic in licenses:
        if norm(lic["code"]) == t or norm(lic["name"]) == t:
            return lic["code"]
    codes = {lic["code"] for lic in licenses}
    for test, code in LICENSE_HINTS:
        if test(t) and code in codes:
            return code
    for lic in licenses:
        n = norm(lic["name"])
        if n and (n in t or t in n):
            return lic["code"]
    return None


def split_licenses(text: str) -> list[str]:
    return [p.strip() for p in re.split(r"[;,+]|\s&\s|\set\s", text, flags=re.I) if p.strip()]


def license_code_for(name: str) -> str:
    return ("L-" + norm(name).replace(" ", "-"))[:40]


# ------------------------------------------------------------------ reading
@dataclass
class Sheet:
    name: str
    raw: list[list[Any]]   # cell values as stored: numbers, dates, text
    text: list[list[str]]  # values as text, for display and extra columns


def _fmt(v: Any) -> str:
    if is_blank(v):
        return ""
    if isinstance(v, datetime):
        return v.date().isoformat() if v.time() == datetime.min.time() else v.isoformat(sep=" ", timespec="minutes")
    if isinstance(v, date):
        return v.isoformat()
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v).strip()


def read_workbook(data: bytes, filename: str) -> list[Sheet]:
    name = filename.lower()
    if name.endswith(".csv"):
        text = data.decode("utf-8-sig", errors="replace")
        try:
            dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t")
        except csv.Error:
            dialect = csv.excel
        rows: list[list[Any]] = [list(r) for r in csv.reader(io.StringIO(text), dialect)]
        return [Sheet("CSV", rows, [[_fmt(v) for v in r] for r in rows])]
    if name.endswith(".xls"):
        import xlrd
        book = xlrd.open_workbook(file_contents=data)
        sheets = []
        for sh in book.sheets():
            raw = []
            for r in range(sh.nrows):
                row: list[Any] = []
                for c in range(sh.ncols):
                    cell = sh.cell(r, c)
                    if cell.ctype == xlrd.XL_CELL_DATE:
                        row.append(xlrd.xldate.xldate_as_datetime(cell.value, book.datemode))
                    else:
                        row.append(cell.value)
                raw.append(row)
            sheets.append(Sheet(sh.name, raw, [[_fmt(v) for v in r] for r in raw]))
        return sheets
    from openpyxl import load_workbook
    wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    sheets = []
    for ws in wb.worksheets:
        raw = [list(r) for r in ws.iter_rows(values_only=True)]
        while raw and all(is_blank(v) for v in raw[-1]):
            raw.pop()
        sheets.append(Sheet(ws.title, raw, [[_fmt(v) for v in r] for r in raw]))
    wb.close()
    return sheets


def sha256_of(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def describe(sheet: Sheet, header_row: int | None = None) -> dict[str, Any]:
    hr = detect_header_row(sheet.raw) if header_row is None else header_row
    width = max((len(r) for r in sheet.raw), default=0)
    headers = clean_headers(sheet.raw[hr] if hr < len(sheet.raw) else [], width)
    mapping = guess_mapping(headers)
    body = [r for r in sheet.text[hr + 1:] if any(v for v in r)]
    return {
        "name": sheet.name, "headerRow": hr, "headers": headers, "signature": signature_of(headers),
        "rowCount": len(body), "preview": [(r + [""] * width)[:width] for r in body[:5]],
        "mapping": mapping, "score": mapping_score(mapping),
    }


def parse_file(data: bytes, filename: str) -> dict[str, Any]:
    sheets = [describe(s) for s in read_workbook(data, filename) if s.raw]
    best = 0
    for i, s in enumerate(sheets):
        b = sheets[best]
        if (s["score"], s["rowCount"]) > (b["score"], b["rowCount"]):
            best = i
    return {"sha256": sha256_of(data), "fields": FIELDS, "sheets": sheets, "bestSheet": best}


@dataclass
class Context:
    licenses: list[dict[str, str]]
    team: dict[str, str] = field(default_factory=dict)
    pumps: dict[str, str] = field(default_factory=dict)
    hours_per_day: float = 8.0


def normalize(sheet: Sheet, header_row: int, mapping: dict[str, int], ctx: Context) -> dict[str, Any]:
    width = max((len(r) for r in sheet.raw), default=0)
    headers = clean_headers(sheet.raw[header_row] if header_row < len(sheet.raw) else [], width)
    mapping = {k: int(v) for k, v in mapping.items() if k in FIELD_KEYS and v is not None and 0 <= int(v) < width}
    mapped = set(mapping.values())
    extra_cols = [c for c in range(width) if c not in mapped]
    header_unit = unit_of(headers[mapping["effort"]]) if "effort" in mapping else None
    pump_by_model = {norm(model): pid for pid, model in ctx.pumps.items()}
    team = {k.upper(): v for k, v in ctx.team.items()}
    pumps = {k.upper(): v for k, v in ctx.pumps.items()}
    unknown: dict[str, str] = {}
    studies = []

    for r in range(header_row + 1, len(sheet.raw)):
        row = list(sheet.raw[r]) + [None] * (width - len(sheet.raw[r]))
        trow = list(sheet.text[r]) + [""] * (width - len(sheet.text[r]))
        if all(is_blank(v) for v in row):
            continue

        def raw(k: str) -> Any:
            return row[mapping[k]] if k in mapping else None

        def shown(k: str) -> str:
            return trow[mapping[k]] if k in mapping else ""

        issues: list[str] = []
        s: dict[str, Any] = {"rowNumber": r + 1, "ref": shown("id") or f"Row {r + 1}", "label": shown("label"),
                             "description": shown("description"), "category": shown("category"),
                             "priority": shown("priority"), "status": shown("status")}

        pump_text = shown("pump")
        if pump_text:
            up = pump_text.upper()
            if up in pumps:
                s["pumpId"], s["pump"] = up, pumps[up]
            else:
                s["pumpId"], s["pump"] = pump_by_model.get(norm(pump_text)), pump_text
        else:
            s["pumpId"], s["pump"] = None, ""
            if "pump" in mapping:
                issues.append("No pump")

        eng = shown("engineer")
        s["engineer"] = team.get(eng.upper(), eng) if eng else ""
        if not eng and "engineer" in mapping:
            issues.append("No engineer")

        lic_text = shown("license")
        codes: list[str] = []
        for part in split_licenses(lic_text) if lic_text else []:
            code = match_license(part, ctx.licenses)
            if not code:
                code = license_code_for(part)
                unknown.setdefault(code, part)
            if code not in codes:
                codes.append(code)
        if not lic_text and "license" in mapping:
            issues.append("No license")
        s["licenses"] = codes
        s["licenseText"] = lic_text

        start = parse_date(raw("start")) or parse_date(shown("start"))
        finish = parse_date(raw("finish")) or parse_date(shown("finish"))
        due = parse_date(raw("due")) or parse_date(shown("due"))
        if not start and "start" in mapping:
            issues.append("Start date not readable" if shown("start") else "No start date")
        if start and finish and finish < start:
            issues.append("Finish before start")
            finish = None
        s["start"] = start.isoformat() if start else None
        s["finish"] = finish.isoformat() if finish else None
        s["due"] = due.isoformat() if due else None

        value, inline_unit = parse_effort(raw("effort"))
        unit_text = shown("unit")
        unit = (unit_of(unit_text) if unit_text else None) or inline_unit or header_unit or "days"
        if unit_text and not unit_of(unit_text):
            issues.append("Effort unit not recognised")
        s["effortRaw"] = shown("effort")
        if value is None or value <= 0:
            s["effortDays"] = None
            if "effort" in mapping:
                issues.append("No effort")
        else:
            days = value / ctx.hours_per_day if unit == "hours" else value * 5 if unit == "weeks" else value
            s["effortDays"] = round(days, 4)

        s["extras"] = {headers[c]: trow[c] for c in extra_cols if trow[c]}
        s["issues"] = issues
        studies.append(s)

    counts: dict[str, int] = {}
    for s in studies:
        for i in s["issues"]:
            counts[i] = counts.get(i, 0) + 1
    return {
        "headers": headers, "extraHeaders": [headers[c] for c in extra_cols],
        "mapping": {k: headers[v] for k, v in mapping.items()}, "signature": signature_of(headers),
        "studies": studies, "unknownLicenses": [{"code": c, "name": n} for c, n in unknown.items()],
        "issueCounts": counts,
    }
