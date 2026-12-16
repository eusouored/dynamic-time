from pathlib import Path
import sys

root = Path(__file__).resolve().parent
parts = ("prelude", "core/time", "core/store", "core/counter", "core/identity",
         "core/adjustments", "core/report", "core/csv", "platform/persistence",
         "platform/premiere", "ui/panel", "main")
bundle = b"".join((root / "src" / (part + ".js")).read_bytes() for part in parts)
target = root / "plugin" / "main.js"
if "--check" in sys.argv:
    if bundle != target.read_bytes():
        sys.exit("plugin/main.js difere do código-fonte. Execute python build.py.")
else:
    target.write_bytes(bundle)
