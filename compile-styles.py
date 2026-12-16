from pathlib import Path
import json
import re

root = Path(__file__).parent
palette = json.loads((root / "palette.json").read_text(encoding="utf-8"))
source = (root / "styles.tokens.css").read_text(encoding="utf-8")
compiled = re.sub(r"@([a-z][a-z-]*)", lambda match: palette[match[1]], source.split("\n", 1)[1])
header = "/* Gerado de styles.tokens.css e palette.json. */\n"
(root / "plugin" / "styles.css").write_text(header + compiled, encoding="utf-8")
