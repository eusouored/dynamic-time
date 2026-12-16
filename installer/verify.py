import argparse
import hashlib
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

from prepare import allowlist, sensitive

parser = argparse.ArgumentParser()
parser.add_argument("--exe", type=Path, required=True)
parser.add_argument("--fake-agent", type=Path, required=True)
parser.add_argument("--test-root", type=Path, help="diretório novo para as instalações isoladas")
parser.add_argument("--plugin", type=Path, default=Path(__file__).resolve().parent.parent / "plugin")
args = parser.parse_args()
exe = args.exe.resolve()
fake_agent = args.fake_agent.resolve()
plugin = args.plugin.resolve()
if args.test_root:
    test_root = args.test_root.resolve()
    try:
        test_root.mkdir(parents=True, exist_ok=False)
    except FileExistsError:
        parser.error("--test-root precisa apontar para um diretório novo")
else:
    test_root = Path(tempfile.mkdtemp(prefix="dynamic-time-installer-"))
marker = test_root / ".dynamic-time-test-root"
marker.touch()
shutil.copy2(fake_agent, test_root / "FakeAdobeAgent.exe")

expected = {p.relative_to(plugin).as_posix(): p.read_bytes()
            for p in plugin.rglob("*") if p.is_file()}
assert set(expected) == allowlist
for name, content in expected.items():
    assert not sensitive.search(content), name

def plugin_target(root):
    return root / "Adobe" / "UXP" / "Plugins" / "External" / "com.dynamic.time_1.0.0"

def invoke(root, expected_code=0):
    result = subprocess.run([str(exe), "--test-root", str(root)],
                            capture_output=True, timeout=30)
    assert result.returncode == expected_code, (
        result.returncode, result.stdout.decode(errors="replace"),
        result.stderr.decode(errors="replace"))

def install_fixture(target, contents):
    for name, content in contents.items():
        path = target / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)

def snapshot(target):
    return {p.relative_to(target).as_posix(): p.read_bytes()
            for p in target.rglob("*") if p.is_file()}

def make_history(root):
    data = root / "Adobe" / "UXP" / "PluginsStorage" / "PPRO" / "26" / "External" / "com.dynamic.time" / "PluginData"
    data.mkdir(parents=True, exist_ok=True)
    contents = {"dados.json": b'{"projects":{"sample":{"days":{"2024-01-01":{"worked":61000}}}}}',
                "dados.bak.json": b'{"projects":{"sample":{"days":{}}}}'}
    for name, content in contents.items():
        (data / name).write_bytes(content)
    return {data / name: content for name, content in contents.items()}

def assert_single_active(root):
    external = plugin_target(root).parent
    active = [p.name for p in external.iterdir()
              if p.is_dir() and p.name.startswith("com.dynamic.time_")]
    assert active == ["com.dynamic.time_1.0.0"], active

def fresh(name):
    root = test_root / name
    root.mkdir()
    (root / ".dynamic-time-test-root").touch()
    shutil.copy2(fake_agent, root / "FakeAdobeAgent.exe")
    return root

# Clean install exercises the Adobe-agent handoff in its isolated test double.
clean = fresh("clean")
invoke(clean)
assert snapshot(plugin_target(clean)) == expected
assert (clean / ".adobe-agent-called").exists()
assert_single_active(clean)
print("Clean install: package extraction and simulated Adobe handoff passed.")

# Upgrade fixture uses the current payload shape with an older stylesheet.
update = fresh("update")
stale = dict(expected)
stale["styles.css"] = stale["styles.css"] + bytes([10]) + b"/* synthetic previous revision */" + bytes([10])
target = plugin_target(update)
install_fixture(target, stale)
previous = snapshot(target)
history = make_history(update)
invoke(update)
assert snapshot(target) == expected
assert_single_active(update)
for path, content in history.items():
    assert path.read_bytes() == content
backups = update / "Adobe" / "UXP" / "DynamicTimeBackups"
saved = list(backups.glob("update-*/com.dynamic.time_1.0.0"))
assert len(saved) == 1 and snapshot(saved[0]) == previous
invoke(update)
assert snapshot(target) == expected and snapshot(saved[0]) == previous
for path, content in history.items():
    assert path.read_bytes() == content
print("Upgrade and retry: one active plugin, previous files and simulated history retained.")

# Simulate process termination after moving the old plugin and before promoting stage.
recovery = fresh("recovery")
backup = recovery / "Adobe" / "UXP" / "DynamicTimeBackups" / "update-interrupted" / "com.dynamic.time_1.0.0"
legacy = {name: content for name, content in stale.items() if name != "assets/hourglass.svg"}
install_fixture(backup, legacy)
pending = backup.parent / "update.pending"
pending.write_text("com.dynamic.time" + chr(10) + "com.dynamic.time_1.0.0" + chr(10), encoding="utf-8")
history = make_history(recovery)
invoke(recovery, expected_code=1)
assert snapshot(plugin_target(recovery)) == legacy
assert not pending.exists()
assert_single_active(recovery)
for path, content in history.items():
    assert path.read_bytes() == content
print("Interrupted-upgrade recovery: validated legacy 1.0.0 copy (without hourglass asset) restored; retry requested.")

invoke(recovery)
assert snapshot(plugin_target(recovery)) == expected
assert_single_active(recovery)
for path, content in history.items():
    assert path.read_bytes() == content
print("Retry after recovery: revision installed and history preserved.")

# Never delete or overwrite Adobe-managed content when the agent yields partial files.
partial = fresh("partial-agent")
(partial / ".agent-partial").touch()
invoke(partial, expected_code=1)
target = plugin_target(partial)
assert target.is_dir()
assert snapshot(target) == {"manifest.json": expected["manifest.json"]}
assert (partial / ".adobe-agent-called").exists()
print("Partial Adobe handoff: incomplete target reported and left untouched.")

print("Installer SHA-256:", hashlib.sha256(exe.read_bytes()).hexdigest())
print("Test root:", test_root)
