"""Packs browser/ into def-phrase-browser.zip, for Chrome and Edge, and .xpi, for Firefox: one script, made of these files as they are.
The names have no version, so that a link to the newest release stays right. With a folder, writes the first there too, to load it from: python3 build_browser.py FOLDER"""
import json
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).parent
FILES = ["lib.js", "help.js", "palette.json", "syntaxes/def.tmLanguage.json", "browser/grammar.js", "browser/files.js", "browser/colors.js", "browser/page.js"]

modules = []
for name in FILES:
    text = (HERE / name).read_text(encoding="utf-8")
    body = f"module.exports = {text};" if name.endswith(".json") else text
    modules.append(f"{json.dumps(name)}(module, exports, require) {{\n{body}\n}},\n")
script = """(() => {
const process = { platform: 'linux', env: { DEF_PHRASE_PKG: '/packages' } };
const files = {
""" + "".join(modules) + """};
const made = {};
const load = name => {
  if (!made[name]) files[name](made[name] = { exports: {} }, made[name].exports, asked => {
    const node = { fs: 'fs', path: 'path', os: 'os' }[asked];
    if (node) return node === 'os' ? { homedir: () => '/' } : load('browser/files.js')[node];
    const file = Object.keys(files).find(one => one === new URL(asked, 'file:///' + name).pathname.slice(1).replace(/^(lib|help)$/, '$1.js'));
    return load(file);
  });
  return made[name].exports;
};
load('browser/page.js');
})();
"""
manifest = json.loads((HERE / "browser/manifest.json").read_text(encoding="utf-8"))
# Firefox leaves a manifest of version 3 without the pages it asks for until the person allows them, and on Android nowhere
# asks: with version 2 they come with the installation
firefox = {**manifest, "manifest_version": 2, "permissions": manifest["permissions"] + manifest["host_permissions"]}
del firefox["host_permissions"], firefox["minimum_chrome_version"]
del manifest["browser_specific_settings"]

parts = {"def-phrase.js": script.encode(), "icon.png": (HERE / "icon.png").read_bytes(), "LICENSE.txt": (HERE / "LICENSE").read_bytes()}
for kind, said in {"zip": manifest, "xpi": firefox}.items():
    out = HERE / f"def-phrase-browser.{kind}"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as pack:
        for name, data in {"manifest.json": json.dumps(said, indent=2).encode(), **parts}.items():
            pack.writestr(name, data)
            if len(sys.argv) > 1 and kind == "zip":
                Path(sys.argv[1]).mkdir(parents=True, exist_ok=True)
                (Path(sys.argv[1]) / name).write_bytes(data)
    print(f"wrote {out}")
