"""Isolated Windows installer integration checks for the adjacent dist build.

Run after building 1.0.5: python tests/installer_test.py
Uses only temporary profile roots and a compiled Adobe agent double.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from zipfile import ZipFile


TESTS = Path(__file__).resolve().parent
ROOT = TESTS.parent
DIST = ROOT / "dist"
EXE = DIST / "Instalar-Dynamic-Time-1.0.5.exe"
CCX = DIST / "DynamicTime.ccx"
AGENT_SOURCE = TESTS / "AdobeAgentDouble.cs"
VERSION = "1.0.5"
OLD_VERSION = "1.0.4"
PLUGIN_ID = "com.dynamic.time"
STORE_REL = Path("Adobe/UXP/PluginsStorage/PPRO/26/External") / PLUGIN_ID / "PluginData"


def require(condition: bool, message: str) -> None:
    if not condition:
        raise AssertionError(message)


def compile_agent(output: Path) -> None:
    system_root = os.environ.get("SystemRoot")
    require(bool(system_root), "Este teste do instalador precisa ser executado no Windows.")
    compiler = Path(system_root) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    if not compiler.exists():
        compiler = Path(system_root) / "Microsoft.NET/Framework/v4.0.30319/csc.exe"
    require(compiler.is_file(), "Compilador C# .NET Framework não encontrado.")
    subprocess.run([str(compiler), "/nologo", "/target:exe", "/optimize+",
                    "/reference:System.IO.Compression.dll",
                    "/reference:System.IO.Compression.FileSystem.dll",
                    "/out:" + str(output), str(AGENT_SOURCE)], check=True,
                   capture_output=True, text=True, timeout=60)


def read_package(path: Path) -> dict[str, bytes]:
    with ZipFile(path) as archive:
        return {name: archive.read(name) for name in archive.namelist()}


def file_map(root: Path) -> dict[str, bytes]:
    if not root.exists():
        return {}
    return {p.relative_to(root).as_posix(): p.read_bytes()
            for p in root.rglob("*") if p.is_file()}


def profile(base: Path, name: str, old: dict[str, bytes] | None):
    root = base / name
    root.mkdir()
    (root / ".dynamic-time-test-root").write_text("isolated test root\n", encoding="ascii")
    shutil.copyfile(base / "FakeAdobeAgent.exe", root / "FakeAdobeAgent.exe")
    uxp = root / "Adobe/UXP"
    external = uxp / "Plugins/External"
    if old is not None:
        previous = external / f"{PLUGIN_ID}_{OLD_VERSION}"
        previous.mkdir(parents=True)
        for rel, value in old.items():
            target = previous / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(value)
    store = root / STORE_REL
    store.mkdir(parents=True)
    history = {
        "version": 1,
        "projects": {"synthetic-project": {"days": {
            "2024-01-02": {"worked": 61000, "pauses": {"manual": 7000}}
        }}}
    }
    (store / "dados.json").write_text(json.dumps(history, separators=(",", ":")), encoding="utf-8")
    (store / "dados.bak.json").write_text('{"version":1,"projects":{}}', encoding="utf-8")
    return root, uxp, external, store, file_map(store)


def run(exe: Path, case, expected_code: int = 0) -> None:
    result = subprocess.run([str(exe), "--test-root", str(case[0])],
                            capture_output=True, timeout=30)
    require(result.returncode == expected_code,
            f"Installer exit {result.returncode}, expected {expected_code}; stderr={result.stderr!r}")
    require(file_map(case[3]) == case[4], "Installer changed simulated plugin history bytes.")


def active(case, expected: dict[str, bytes]) -> Path:
    directories = sorted(p.name for p in case[2].iterdir() if p.is_dir() and p.name.startswith(PLUGIN_ID + "_"))
    target = case[2] / f"{PLUGIN_ID}_{VERSION}"
    require(directories == [target.name], f"Expected one active plugin copy, found {directories}")
    require(file_map(target) == expected, "Active plugin files differ from the build payload.")
    return target


def registration(case) -> None:
    registry = case[1] / "PluginsInfo/v1/premierepro.json"
    value = json.loads(registry.read_text(encoding="utf-8"))
    require(value == {"plugins": [{"pluginId": PLUGIN_ID, "versionString": VERSION}]},
            f"Unexpected simulated registration: {value!r}")


def main() -> None:
    require(EXE.is_file() and CCX.is_file(),
            "Build 1.0.5 not found; expected ../dist/Instalar-Dynamic-Time-1.0.5.exe and DynamicTime.ccx")
    current = read_package(CCX)
    manifest = json.loads(current["manifest.json"])
    require(manifest.get("id") == PLUGIN_ID and manifest.get("version") == VERSION,
            "Adjacent CCX is not the expected 1.0.5 payload.")
    require(len(current) == 13, f"Expected 13 runtime files, got {len(current)}.")
    old = dict(current)
    old_manifest = dict(manifest)
    old_manifest["version"] = OLD_VERSION
    old["manifest.json"] = json.dumps(old_manifest, indent=2).encode("utf-8")
    old["main.js"] = b"// synthetic, isolated 1.0.4 predecessor; no user code or data\n"

    with tempfile.TemporaryDirectory(prefix="dynamic-time-installer-test-") as temporary:
        base = Path(temporary).resolve()
        agent = base / "FakeAdobeAgent.exe"
        compile_agent(agent)

        clean = profile(base, "clean", None)
        run(EXE, clean)
        active(clean, current)
        registration(clean)
        require((clean[0] / ".agent-calls").read_text(encoding="utf-8").splitlines() == ["/install"],
                "Clean install should invoke the agent once.")
        print("PASS clean install: exact 1.0.5 payload, one active copy, simulated registration")

        run(EXE, clean)
        require((clean[0] / ".agent-calls").read_text(encoding="utf-8").splitlines() == ["/install"],
                "Idempotent install unexpectedly invoked the agent again.")
        print("PASS repeat install: idempotent, one agent invocation")

        target = active(clean, current)
        (target / "styles.css").write_bytes(b"synthetic damaged file")
        run(EXE, clean)
        active(clean, current)
        require((clean[0] / ".agent-calls").read_text(encoding="utf-8").splitlines() == ["/install"],
                "Repair of an existing target should not register another copy.")
        print("PASS repair: damaged payload restored without changing history")

        update = profile(base, "upgrade", old)
        run(EXE, update)
        active(update, current)
        registration(update)
        saved = list((update[1] / "DynamicTimeBackups").glob(f"*/{PLUGIN_ID}_{OLD_VERSION}"))
        require(len(saved) == 1 and file_map(saved[0]) == old,
                "Update did not preserve the synthetic previous plugin in its backup transaction.")
        print("PASS update 1.0.4 -> 1.0.5: one active copy, exact old-code backup, history unchanged")

        duplicate = profile(base, "duplicate", old)
        new_target = duplicate[2] / f"{PLUGIN_ID}_{VERSION}"
        new_target.mkdir(parents=True)
        for rel, value in current.items():
            dest = new_target / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(value)
        before = {str(p.relative_to(duplicate[0])): p.read_bytes()
                  for p in duplicate[0].rglob("*") if p.is_file()}
        run(EXE, duplicate, 1)
        after = {str(p.relative_to(duplicate[0])): p.read_bytes()
                 for p in duplicate[0].rglob("*") if p.is_file()}
        require(before == after, "Duplicate-version refusal changed profile files.")
        print("PASS duplicate active versions: refused without mutating either copy")

        missing = profile(base, "no-agent", old)
        (missing[0] / "FakeAdobeAgent.exe").unlink()
        before = file_map(missing[0])
        run(EXE, missing, 1)
        require(before == file_map(missing[0]), "Absent agent should preserve all files.")
        print("PASS missing agent: original installation intact")

        retry = profile(base, "rollback-retry", old)
        (retry[0] / ".fail-with-partial").touch()
        run(EXE, retry, 1)
        previous = retry[2] / f"{PLUGIN_ID}_{OLD_VERSION}"
        require(file_map(previous) == old, "Failed agent update did not restore the previous version.")
        require(not (retry[2] / f"{PLUGIN_ID}_{VERSION}").exists(),
                "Partial target remained active after rollback.")
        require(list((retry[1] / "DynamicTimeBackups").glob("*/instalacao-incompleta/manifest.json")),
                "Partial installation was not retained in the recovery transaction.")
        (retry[0] / ".fail-with-partial").unlink()
        run(EXE, retry)
        active(retry, current)
        registration(retry)
        print("PASS failed partial update + retry: previous version restored, then update completed")


if __name__ == "__main__":
    main()
