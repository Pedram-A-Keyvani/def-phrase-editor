"""Packs this folder into def-phrase-<version>.vsix without Node or vsce. The extension
uses your own def-phrase compiler (setting def-phrase.compiler), so neither it nor any
library is inside.
Install it with:  code --install-extension def-phrase-<version>.vsix
With --marketplace, the one to publish there: def-phrase-<version>-marketplace.vsix"""
import json
import sys
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

HERE = Path(__file__).parent
FILES = ["package.json", "language-configuration.json", "toml-language-configuration.json",
         "syntaxes/def.tmLanguage.json", "syntaxes/toml.tmLanguage.json", "syntaxes/def-package.tmLanguage.json", "package-language-configuration.json", "README.md",
         "icon.png",
         "extension.js", "lib.js", "format.js", "help.js", "plan.js", "palette.json",
         *(page.relative_to(HERE).as_posix() for page in sorted((HERE / "walkthrough").glob("*.md"))),
         "skills/write-def-phrase/SKILL.md", "skills/new-word/SKILL.md", "skills/fix-problems/SKILL.md"]

package = json.loads((HERE / "package.json").read_text(encoding="utf-8"))
# the one for the Marketplace is the same, and says where it is from: VS Code updates it, so it does not look on GitHub
marketplace = "--marketplace" in sys.argv[1:]
if marketplace:
    package["updates"] = "marketplace"
site = package["repository"]["url"]
# `__ext_def`: VS Code offers the extension to who opens such a file
endings = [end[1:] for language in package["contributes"]["languages"] if language["id"] == package["name"] for end in language["extensions"]]
tags = package["keywords"] + [f"__ext_{end}" for end in endings]
manifest = f"""<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="{package['name']}" Version="{package['version']}" Publisher="{package['publisher']}" />
    <DisplayName>{package['displayName']}</DisplayName>
    <Description xml:space="preserve">{escape(package['description'])}</Description>
    <Tags>{escape(",".join(tags))}</Tags>
    <Categories>{escape(",".join(package['categories']))}</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="{package['engines']['vscode']}" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace" />
      <Property Id="Microsoft.VisualStudio.Code.ExecutesCode" Value="true" />
      <Property Id="Microsoft.VisualStudio.Services.Links.Source" Value="{site}.git" />
      <Property Id="Microsoft.VisualStudio.Services.Links.Getstarted" Value="{site}.git" />
      <Property Id="Microsoft.VisualStudio.Services.Links.GitHub" Value="{site}.git" />
      <Property Id="Microsoft.VisualStudio.Services.Links.Support" Value="{package['bugs']['url']}" />
      <Property Id="Microsoft.VisualStudio.Services.Links.Learn" Value="{package['homepage']}" />
      <Property Id="Microsoft.VisualStudio.Services.Branding.Color" Value="{package['galleryBanner']['color']}" />
      <Property Id="Microsoft.VisualStudio.Services.Branding.Theme" Value="{package['galleryBanner']['theme']}" />
      <Property Id="Microsoft.VisualStudio.Services.GitHubFlavoredMarkdown" Value="true" />
      <Property Id="Microsoft.VisualStudio.Services.Content.Pricing" Value="Free" />
    </Properties>
    <License>extension/LICENSE.txt</License>
    <Icon>extension/icon.png</Icon>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code" />
  </Installation>
  <Dependencies />
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE.txt" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/icon.png" Addressable="true" />
  </Assets>
</PackageManifest>
"""
content_types = """<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension=".js" ContentType="application/javascript" />
  <Default Extension=".json" ContentType="application/json" />
  <Default Extension=".md" ContentType="text/markdown" />
  <Default Extension=".png" ContentType="image/png" />
  <Default Extension=".txt" ContentType="text/plain" />
  <Default Extension=".vsixmanifest" ContentType="text/xml" />
</Types>
"""
out = HERE / f"{package['name']}-{package['version']}{'-marketplace' if marketplace else ''}.vsix"
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as vsix:
    vsix.writestr("extension.vsixmanifest", manifest)
    vsix.writestr("[Content_Types].xml", content_types)
    for name in FILES:
        if name == "package.json" and marketplace:
            vsix.writestr("extension/package.json", json.dumps(package, indent=2, ensure_ascii=False) + "\n")
        else:
            vsix.write(HERE / name, f"extension/{name}")
    vsix.write(HERE / "LICENSE", "extension/LICENSE.txt") # a file there needs an ending, which says its kind

with zipfile.ZipFile(out) as vsix:
    names = set(vsix.namelist())
needed = {"extension/extension.js", "extension/lib.js", "extension/package.json"}
missing = needed - names
if missing:
    raise SystemExit(f"the package is missing {sorted(missing)}")
if any(name.endswith((".def", ".py")) for name in names):
    raise SystemExit("the package has .def or .py files: the interpreter and the libraries are not part of it")
print("wrote", out)
