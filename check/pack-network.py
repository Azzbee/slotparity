"""Create or verify the small, standalone bilingual download."""
import hashlib
import json
from pathlib import Path
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/pack/SlotParity-Network.zip"
FILES = ["SlotParity-Network.html", "public/NETWORK.txt", "LICENSE",
         "integrations/network.json", "integrations/network-corrected.json"]


def build(check_only):
    contents = {Path(p).name: (ROOT / p).read_bytes() for p in FILES}
    html = contents["SlotParity-Network.html"].decode("utf-8")
    assert "connect-src 'none'" in html and "Vérifier l’exemple corrigé" in html
    assert "Try sample" in html and "__JS_HASH__" not in html
    assert json.loads(contents["network.json"])["calls"] == json.loads(
        contents["network-corrected.json"])["calls"]
    contents["SHA256SUMS.txt"] = "".join(
        f"{hashlib.sha256(v).hexdigest()}  {k}\n" for k, v in sorted(contents.items())
    ).encode()
    if not check_only:
        with zipfile.ZipFile(OUT, "w") as archive:
            for name, data in sorted(contents.items()):
                z = zipfile.ZipInfo("SlotParity-Network/" + name, (2026, 12, 12, 0, 0, 0))
                z.create_system = 3
                z.external_attr = 0o100644 << 16
                archive.writestr(z, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(OUT) as archive:
        assert archive.testzip() is None
        assert archive.namelist() == ["SlotParity-Network/" + k for k in sorted(contents)]
        for k, data in contents.items():
            assert archive.read("SlotParity-Network/" + k) == data
    print(len(contents), "network files verified.", hashlib.sha256(OUT.read_bytes()).hexdigest())


if __name__ == "__main__":
    if sys.argv[1:] not in ([], ["--check"]):
        raise SystemExit("Usage: python3 check/pack-network.py [--check]")
    build("--check" in sys.argv)
