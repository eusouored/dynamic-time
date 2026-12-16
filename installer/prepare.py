import hashlib
from pathlib import Path
import re
import struct
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import argparse

work = Path(__file__).resolve().parent

allowlist = {
    "index.html", "main.js", "styles.css", "manifest.json", "LICENSE.txt",
    "assets/logo.svg", "assets/hourglass.svg",
    "icons/dark.png", "icons/dark@2x.png", "icons/light.png", "icons/light@2x.png",
    "icons/icon-48.png", "icons/icon-48@2x.png",
}
sensitive = re.compile(
    rb"[a-z]:[\\/]+users[\\/][a-z0-9_-]+|[\\/](?:home|users)[\\/][a-z0-9_-]+|"
    rb"authorization:\s*bearer|sk-(?:proj-)?[a-z0-9_-]{16,}|"
    rb"begin [a-z ]*private key|ghp_[a-z0-9]{20,}|akia[a-z0-9]{16}",
    re.I,
)
def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--plugin", type=Path, default=work.parent / "plugin")
    plugin = parser.parse_args().plugin.resolve()
    if not plugin.is_dir():
        parser.error("Pasta do plugin inexistente: " + str(plugin))
    files={p.relative_to(plugin).as_posix():p.read_bytes() for p in plugin.rglob("*") if p.is_file()}
    assert set(files)==allowlist, "A lista de arquivos do plugin diverge da allowlist: " + repr(sorted(set(files)^allowlist))
    for name,data in files.items():
        assert not sensitive.search(data), name
        if name.endswith(".png"):
            assert data.startswith(b"\x89PNG\r\n\x1a\n")
            chunks=[]
            pos=8
            while pos<len(data):
                size,kind=struct.unpack_from(">I4s",data,pos)
                chunks.append(kind); pos+=12+size
            assert pos==len(data) and chunks[-1]==b"IEND"
            assert not set(chunks)&{b"tEXt",b"iTXt",b"zTXt",b"eXIf"}, (name,chunks)
        if name.endswith(".svg"):
            assert b"<metadata" not in data.lower() and b"<!--" not in data
        print(name,len(data),hashlib.sha256(data).hexdigest())
    with ZipFile(work/"DynamicTime.ccx","w",ZIP_DEFLATED,compresslevel=9) as ccx:
        for name,data in sorted(files.items()):
            entry = ZipInfo(name)
            ccx.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    payload=(work/"DynamicTime.ccx").read_bytes()
    (work/"PayloadInfo.cs").write_text(
        "internal static class PayloadInfo {\n"
        "    internal const string Sha256 = \"" + hashlib.sha256(payload).hexdigest() + "\";\n"
        "    internal static readonly string[] Names = {\n" +
        "".join('        "'+n+'",\n' for n in sorted(allowlist))+
        "    };\n}\n",encoding="utf-8"
    )
    img=files["icons/icon-48.png"]
    size=struct.unpack_from(">I",img,16)[0]
    (work/"DynamicTime.ico").write_bytes(struct.pack("<3H4B2H2I",0,1,1,size,size,0,0,1,32,len(img),22)+img)


if __name__ == "__main__":
    main()
