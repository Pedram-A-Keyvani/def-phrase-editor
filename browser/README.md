# def-phrase for browsers

Colors the `.def` files you open on github.com, as the extension for VS Code does. There is nothing to set: open
[a file](https://github.com/Pedram-A-Keyvani/def-phrase-sample/blob/main/black-jack/black-jack.def).

## Install

It is in no store yet, so the browser installs it from a file.

### Chrome and Edge, on a computer

1. Download [def-phrase-browser.zip](https://github.com/Pedram-A-Keyvani/def-phrase-editor/releases/latest/download/def-phrase-browser.zip), and unzip it into a folder that you keep: the browser reads it from there.
2. Open `chrome://extensions`, or `edge://extensions`.
3. Turn on **Developer mode**.
4. Choose **Load unpacked**, and the folder.

### Firefox, on a computer

1. Download [def-phrase-browser.xpi](https://github.com/Pedram-A-Keyvani/def-phrase-editor/releases/latest/download/def-phrase-browser.xpi): right-click, **Save Link As…**.
2. Open `about:debugging#/runtime/this-firefox`.
3. Choose **Load Temporary Add-on…**, and the `.xpi`. It stays until Firefox is closed.

### Firefox, on Android

It needs **Firefox Nightly**, as the file is not signed by Mozilla.

1. Download [def-phrase-browser.xpi](https://github.com/Pedram-A-Keyvani/def-phrase-editor/releases/latest/download/def-phrase-browser.xpi).
2. In `about:config`, set `xpinstall.signatures.required` to `false`. This is for every extension, so install only files you trust.
3. In **Settings → About Firefox Nightly**, tap the logo five times.
4. In **Settings**, choose **Install extension from file**, and the `.xpi`.

Chrome on Android has no extensions.

For a newer version, do the same again.

## When there are no colors

- **Reload the page**, and wait some seconds: the first time, it downloads the words of the app's packages. They are kept.
- **Is the tab private?** An extension does not run there until you allow it.
- **Only some colors?** The words of packages come from GitHub, which answers 60 questions an hour, and only for public
  repositories. The browser's console says what is missing.

## What differs from VS Code

- There is no compiler here, so a few words are colored another way.
- In C, HTML, CSS and JavaScript, only texts, comments and numbers are colored.
- There is no hover.

## Change it

In a clone of this repository, `python3 build_browser.py packed` writes the two files, and the folder `packed` to load. See
[WORKING.md](../WORKING.md).
