# Working on the extension

## Build a .vsix

You need git and Python 3, nothing else: no Node.js, npm or `vsce`.

```console
git clone https://github.com/Pedram-A-Keyvani/def-phrase-editor
```

```console
cd def-phrase-editor
```

```console
python3 build_vsix.py
```

On a Mac, `git` and `python3` come with `xcode-select --install`. On Windows, Python from [python.org](https://www.python.org/downloads/windows/) is `py`: run `py build_vsix.py`.

It writes `def-phrase-VERSION.vsix` in the same folder, with the version from `package.json`,
and says which file it wrote. Install it from Extensions: **… → Install from VSIX…**. To build a newer one later, run `git pull`
first, then `python3 build_vsix.py` again.

## How it is made

The extension knows no word of a library: it reads them. The facts of a word (`later`, `indented`,
`has its name`), which its flags set, say how it is written and colored and which place is a name, `not` says how a question
is denied, statements like `NAME is always VALUE` are offered from their own declaration, and a phrase
that a line writes another way (`until it QUESTION`) is in the chapter's `find.index`. What it does
know is what the kernel reads (`resources`, the facts of a word, the kinds of values), and that `def` starts a definition.

A language whose body is C (`WORD["in c"]`) lists the words of its other lines in the comment over it: they are colored, and a hover
shows what is said there. VS Code colors C before any file is read, so `make_grammar.py` reads those languages from def-phrase-lib
beside this folder, and writes their colors into `syntaxes/`. Run it when one changes; a test says so.

Python 3 builds the `.vsix`; Node.js runs the tests. The extension runs the compiler that
`def-phrase.compiler` names, or the one on your PATH.

| File | Is |
|---|---|
| `browser/` | the extension for Chrome, Edge and Firefox: the colors, on GitHub's pages. It is `lib.js`, `help.js` and the grammar as they are, with files in memory; `python3 build_browser.py` packs it. Without the compiler, a few words are colored another way, and C, HTML and CSS have only their texts, comments and numbers |
| `extension.js` | connects everything to VS Code: commands, hover, Ctrl+click, Find All References, colors, IntelliSense, errors |
| `lib.js` | reads `.def` files: definitions, phrases, variables, libraries, references (no VS Code in it) |
| `help.js` | the hover help for library files: keys, facts and the names in C bodies |
| `format.js` | Format Document: how a file reads best |
| `plan.js` | the page of the plan panel (**Write from a plan…**): it shows and edits; the extension runs the compiler |
| `tests/` | Node tests, with a stand-in for VS Code. `beside.js` finds the compiler and a library beside this folder; a test that needs them is skipped without. `live.js` starts the extension on real files, with their packages installed |
| `skills/` | what **Add the skills to this folder** gives AI agents |
| `make_grammar.py` | writes `syntaxes/def.tmLanguage.json`, the coloring grammar; to color another language's bodies, add it to `LANGUAGES` |
| `make_palette.py` | checks the colors' contrast (4.5 or more; 3 for flags and comments) and writes them into `package.json` |
| `palette.json` | the colors, for light and dark themes |
| `syntaxes/toml.tmLanguage.json`, `toml-language-configuration.json` | coloring, comments, brackets and quotes for `.toml` files |
| `build_vsix.py` | packs the extension into `def-phrase-VERSION.vsix`, without Node |

Run these from this folder. Regenerate the grammar or the palette only after editing its source:

```console
python3 make_grammar.py
```

```console
python3 make_palette.py
```

Run the tests:

```console
node --test tests/*.test.js
```

`tests/right.test.js` is what a release rests on. It opens every app beside this folder with its packages installed, as a
person has them, and compares the hover and the color of every word with what the compiler says of it, also while the file is
typed in. It also has the limits for how long a key, a hover and opening a file may take. See the times with:

```console
TIMES=1 node --test tests/right.test.js
```

The Release workflow runs all of them with the compiler, the library and the samples beside it, and stops when one of those is
not there.

Then build and install the `.vsix` and reload VS Code: **Developer: Reload Window**.
