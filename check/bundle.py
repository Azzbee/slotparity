"""Build the portable, public buyer package. Uses only Python's standard library."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
import re
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = ROOT / "public" / "pack" / "SlotParity.zip"
FILES = {
    "SlotParity.html": "SlotParity.html",
    "LICENSE.txt": "LICENSE",
    "START-HERE.txt": "public/START-HERE.txt",
    "reports/Audit-EN.pdf": "reports/sample-en.pdf",
    "reports/Audit-FR.pdf": "reports/sample-fr.pdf",
    "reports/Scope-EN.pdf": "reports/scope-en.pdf",
    "reports/Scope-FR.pdf": "reports/scope-fr.pdf",
    "reports/Monthly.pdf": "reports/monthly.pdf",
    "examples/calls.json": "integrations/retell.json",
    "examples/calendar.json": "integrations/google.json",
    "examples/calendar-corrected.json": "integrations/google-reconciled.json",
}


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def collect() -> dict[str, bytes]:
    payload = {name: (ROOT / src).read_bytes() for name, src in FILES.items()}
    for name, data in payload.items():
        assert data, name
        if name.endswith(".pdf"):
            assert data.startswith(b"%PDF-"), name
        elif name.endswith(".json"):
            assert json.loads(data)
        elif name.endswith(".html"):
            assert b"__KIT__" not in data and b'connect-src \'none\'' in data
            assert b"Try a sample" in data
    payload["SHA256SUMS.txt"] = "".join(
        digest(raw) + "  " + name + "\n" for name, raw in sorted(payload.items())
    ).encode()
    return payload


def main(check: bool) -> None:
    data = collect()
    if not check:
        with zipfile.ZipFile(PACKAGE, "w") as out:
            for name, raw in sorted(data.items()):
                entry = zipfile.ZipInfo("SlotParity/" + name, (2026, 12, 12, 0, 0, 0))
                entry.external_attr = 0o100644 << 16
                entry.create_system = 3
                out.writestr(entry, raw, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(PACKAGE) as bundle:
        assert bundle.testzip() is None
        assert bundle.namelist() == ["SlotParity/" + n for n in sorted(data)]
        for name, raw in data.items():
            assert bundle.read("SlotParity/" + name) == raw, name
    for doc in ("README.md", "README.fr.md"):
        text = (ROOT / doc).read_text(encoding="utf-8")
        assert "https://github.com/Azzbee/slotparity/raw/refs/heads/main/public/pack/SlotParity.zip" in text
        for link in re.findall(r"\]\(([^)#]+)\)", text):
            if ":" not in link:
                assert (ROOT / link).is_file(), link
    print(len(data), "members verified.", PACKAGE.name, digest(PACKAGE.read_bytes()))


if __name__ == "__main__":
    if sys.argv[1:] not in ([], ["--check"]):
        raise SystemExit("Usage: python3 check/bundle.py [--check]")
    main(bool(sys.argv[1:]))
