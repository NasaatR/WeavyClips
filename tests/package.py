"""Build the portable MV3 archive without Node packages or test fixtures."""
from pathlib import Path
import hashlib
import io
import json
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
version = manifest["version"]
if version != json.loads((root / "package.json").read_text(encoding="utf-8"))["version"]:
    raise SystemExit("Package and manifest versions differ")
archive = root / "downloads" / ("WeavyClips-" + version + ".zip")
archive.parent.mkdir(exist_ok=True)
files = {p.name: p.read_bytes() for p in sorted(root.iterdir()) if p.is_file()
         and (p.suffix in {".js", ".css", ".html"} or p.name in {"manifest.json", "default-backup.json", "LICENSE"})}
for name in [manifest["options_page"], manifest["action"]["default_popup"],
             manifest["background"]["service_worker"], "help.html",
             *(f for entry in manifest["content_scripts"] for k in ("css", "js") for f in entry.get(k, []))]:
    if name not in files:
        raise SystemExit("Missing runtime file " + name)
files["PACKAGE-CONTENTS.sha256"] = "".join(
    hashlib.sha256(data).hexdigest()+"  "+name+"\n" for name,data in files.items()).encode()
out = io.BytesIO()
with ZipFile(out,"w") as z:
    for name,data in files.items():
        info = ZipInfo("WeavyClips/"+name, date_time=(2026,1,1,0,0,0))
        info.create_system = 3
        info.external_attr = 0o100644 << 16
        z.writestr(info, data, compress_type=ZIP_DEFLATED, compresslevel=9)
if archive.exists() and archive.read_bytes()!=out.getvalue():
    raise SystemExit("Refusing to overwrite an existing version with different bytes")
if not archive.exists():
    with archive.open('xb') as f:
        f.write(out.getvalue())
print(archive.name,hashlib.sha256(out.getvalue()).hexdigest())
