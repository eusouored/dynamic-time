import hashlib
import json
import os
import re
from pathlib import Path
import struct
import subprocess
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parent.parent
plugin = root / "plugin"
installer = root / "installer"
output = root / "dist"
output.mkdir(exist_ok=True)

names = (
    "LICENSE.txt", "assets/hourglass.svg", "assets/logo.svg", "icons/dark.png",
    "icons/dark@2x.png", "icons/icon-48.png", "icons/icon-48@2x.png",
    "icons/light.png", "icons/light@2x.png", "index.html", "main.js", "manifest.json", "styles.css",
)
if {path.relative_to(plugin).as_posix() for path in plugin.rglob("*") if path.is_file()} != set(names):
    raise SystemExit("O diretório do painel diverge da lista de arquivos da versão.")
manifest = json.loads((plugin / "manifest.json").read_text(encoding="utf-8"))
version = manifest["version"]
if manifest["id"] != "com.dynamic.time" or not re.fullmatch(r"\d+\.\d+\.\d+", version):
    raise SystemExit("Identidade ou versão do painel incorreta.")

ccx = output / "DynamicTime.ccx"
with ZipFile(ccx, "w") as archive:
    for name in names:
        entry = ZipInfo(name, (2026, 12, 15, 22, 56, 26))
        entry.create_system = 0
        archive.writestr(entry, (plugin / name).read_bytes(), compress_type=ZIP_DEFLATED)
digest = hashlib.sha256(ccx.read_bytes()).hexdigest()
entries = ",\n".join("        " + json.dumps(name) for name in names)
payload = output / "PayloadInfo.cs"
payload.write_text(
    'internal static class PayloadInfo {\n'
    f'    internal const string PluginVersion = "{version}";\n'
    f'    internal const string Sha256 = "{digest}";\n'
    '    internal static readonly string[] Names = {\n' + entries + '\n    };\n}\n',
    encoding="utf-8",
)

image = (plugin / "icons/icon-48.png").read_bytes()
width, height = struct.unpack_from(">II", image, 16)
icon = output / "DynamicTime.ico"
icon.write_bytes(struct.pack("<3H4B2H2I", 0, 1, 1, width, height, 0, 0, 1, 32, len(image), 22) + image)
compiler = Path(os.environ["SystemRoot"]) / "Microsoft.NET" / "Framework64" / "v4.0.30319" / "csc.exe"
subprocess.run([
    str(compiler), "/nologo", "/target:winexe", "/platform:x64", "/optimize+",
    "/win32icon:" + str(icon), "/out:" + str(output / f"Instalar-Dynamic-Time-{version}.exe"),
    "/resource:" + str(ccx) + ",DynamicTime.ccx",
    "/resource:" + str(plugin / "LICENSE.txt") + ",LICENSE.txt",
    "/reference:System.IO.Compression.dll", "/reference:System.IO.Compression.FileSystem.dll",
    "/reference:System.Web.Extensions.dll", str(installer / "Installer.cs"),
    str(payload), str(installer / "Wizard.cs"),
], check=True)
print("SHA-256 do CCX: " + digest)
