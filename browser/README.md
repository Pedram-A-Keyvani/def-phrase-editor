# def-phrase for browsers

Colors the `.def` files you open on github.com, as the extension for VS Code does. There is nothing to set: open
[a file](https://github.com/Pedram-A-Keyvani/def-phrase-sample/blob/main/black-jack/black-jack.def).

It is in no store yet, so first pack it, with Python 3:

```console
git clone https://github.com/Pedram-A-Keyvani/def-phrase-editor
cd def-phrase-editor
python3 build_browser.py packed
```

This writes the folder `packed` and `def-phrase-browser-VERSION.zip`, for Chrome and Edge, and `def-phrase-browser-VERSION.xpi`, for Firefox.

## Install

### Chrome and Edge, on a computer

1. Open `chrome://extensions`, or `edge://extensions`.
2. Turn on **Developer mode**.
3. Choose **Load unpacked**, and the folder `packed`. Keep the folder: the browser reads it from there.

### Firefox, on a computer

1. Open `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on…**, and the `.xpi`. It stays until Firefox is closed.

### Firefox, on Android

It needs **Firefox Nightly**, as the file is not signed by Mozilla.

1. Copy the `.xpi` to the phone.
2. In `about:config`, set `xpinstall.signatures.required` to `false`. This is for every extension, so install only files you trust.
3. In **Settings → About Firefox Nightly**, tap the logo five times.
4. In **Settings**, choose **Install extension from file**, and the `.xpi`.

Chrome on Android has no extensions.

## When there are no colors

- **Reload the page**, and wait some seconds: the first time, it downloads the words of the app's packages. They are kept.
- **Is the tab private?** An extension does not run there until you allow it.
- **Only some colors?** The words of packages come from GitHub, which answers 60 questions an hour, and only for public
  repositories. The browser's console says what is missing.

## What differs from VS Code

- There is no compiler here, so a few words are colored another way.
- In C, HTML, CSS and JavaScript, only texts, comments and numbers are colored.
- There is no hover.

To change it, see [WORKING.md](../WORKING.md).
