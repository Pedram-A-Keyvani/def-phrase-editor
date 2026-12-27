# def-phrase for VS Code

**Code like a story** ([why](https://github.com/Pedram-A-Keyvani/def-phrase/blob/main/MANIFESTO.md)), in VS Code: for `.def` programs and libraries. It works with the compiler,
[def-phrase](https://github.com/Pedram-A-Keyvani/def-phrase).

## Install

In VS Code, open Extensions, search for **def-phrase**, and choose **Install**. VS Code keeps it up to date. Or from a terminal:

```console
code --install-extension def-phrase.def-phrase
```

On a Mac, `code` is a command only after you run **Shell Command: Install 'code' command in PATH** from the
Command Palette, once.

Without the Marketplace, download the `.vsix` file from the
[latest release](https://github.com/Pedram-A-Keyvani/def-phrase-editor/releases/latest), and in Extensions choose
**… → Install from VSIX…**. A newer one installs over the old one the same way.

Up to 0.91.0 the extension was called def-lang. 0.92.0 is a new extension, def-phrase, so remove
the old one first (`code --uninstall-extension def-lang.def-lang`). Its settings start with
`def-phrase.` now, and the compiler's is `def-phrase.compiler`.

### Build a .vsix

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
and says which file it wrote. Install it as above. To build a newer one later, run `git pull`
first, then `python3 build_vsix.py` again.

To change the extension itself, see [Working on the extension](#working-on-the-extension).

## Updates

VS Code updates the extension when it comes from the Marketplace. One installed from a `.vsix` file looks for a newer release
of itself on GitHub, once a day and at once after it is installed or updated, and offers to install it (**Update**, **Not now**,
**Don't ask again**). Only GitHub sees the request. Check now with **def-phrase: Check for updates**; turn the daily check off with
`def-phrase.checkForUpdates`. To go from the file to the Marketplace, uninstall it, and install it as above.

## Uninstall

```console
code --uninstall-extension def-phrase.def-phrase
```

or in VS Code: Extensions view → def-phrase → **Uninstall**.

## Before you start

The extension needs the compiler, [def-phrase](https://github.com/Pedram-A-Keyvani/def-phrase). When it finds none, it says so
once at the start: **Install def-phrase…**, **I have it: choose the file…**, **Not now**, or **Don't ask again**, which lasts
until the next version.

**Install def-phrase…**, also in the Command Palette, shows [the line that installs it](https://github.com/Pedram-A-Keyvani/def-phrase#install) and
what it does. It runs in a terminal only when you choose **Run it in a terminal**, and the extension uses def-phrase as soon as it is
there. Choose it again for a newer version. Quit and open VS Code once after that, so that `def-phrase`, and Git if it was
installed too, also work in its terminals.

The extension looks for the compiler where `def-phrase.compiler` says; else beside the file's folder, for those who work on it;
else on your PATH; else where the line puts it.

## With the compiler

### Commands

- **Run this program** (the ▶ button on a `.def` file): runs the app (the file its `package.txt` says it `start`s in) with
  `def-phrase run` in a terminal. If the app needs packages that are not installed yet, it offers
  **Install and run**: `def-phrase install`, then `def-phrase run`.
- **New app…**: `def-phrase new`, in a folder you choose.
- **Add package…**: `def-phrase add`, for the app of the open file. Write the address, and
  `@VERSION` for another than the newest.
- **Install packages**: `def-phrase install`, for the packages the app lists. When a file says a package is not
  installed (a new app, or one moved to another version), the quick fix **Install the packages** does
  this and checks the open files again.
- **Write a line from words…** (and **Write this line another way…**, the quick fix on a line that does
  not read): say in plain words what the line should do, a sentence or a paragraph. `def-phrase find`
  writes it as the phrases say it, and when GitHub Copilot is signed in, its model is told every phrase
  of every library, used by the file or not, and how the language reads (`def-phrase index --models`,
  read once for the libraries of the app and sent first, the same each time), and the file, and writes it as meant; from
  the quick fix, it is also told the line as written and what the compiler said of it. Each answer is tried with the compiler first: a
  line that does not read goes back to the model with the error, up to three times. You pick from the
  lines, marked as reading or not, and the one you pick takes the place of the line, with the
  resources it needs. Nothing leaves VS Code but what Copilot is sent, and only when it is signed in.
- **Make a new word for this line with Copilot**: on a line that does not read, the quick fix or
  **Ctrl+Space** asks Copilot for a word that does what the line says (`def the verdict of WEIGHT and
  HEIGHT`, with its comment and body) and the line written with it (`BMI is the verdict of weight and
  hight`). It is told every phrase, the file and what the compiler said, and what it makes is written
  at once (Ctrl+Z takes it back): the word over the program, the resources it needs, and the line in
  place of yours. One answer is taken. When the same word is naturally said another way, the model
  suggests each other way as its own `def` line directly under the first, over the same body, with
  the same places in capitals; real synonyms only, not merely similar words. The resources the
  compiler names are added, and the lines it writes another way are taken as it writes them: a word
  whose places are in small letters (`def gap between low and high`) gets them in capitals, in its
  line and its body. It needs def-phrase-lib
  v0.33.0 or later. A part that still does not read is left as a comment of its own
  words, to write or to ask for again, and the message says what the compiler said of it.
- **Make a word for the selection with Copilot**: select a part of a line (`POINT1 x`), then the
  light bulb (Ctrl+.) or the context menu. You are asked first how the part is written with a new
  word (`x of POINT1`), then for the word's line, made from what you wrote: its values are its places,
  in capitals (`def x of POINT1`). Copilot is sent only these, not the line or the file, with the
  language page, and writes only its comment and body (with any other natural way to say it stacked
  over that body); the word goes over the
  program; the part is written as you said, and the rest of the line stays as you wrote it. The line
  may be a comment, or not read yet: only the word is checked. So a program is built a word at a
  time, each named by you, where it is needed.

Each answer Copilot gives is written, as it gave it, to the **def-phrase** output (View → Output),
so you can see what it wrote and what the extension took from it.
- **Write from a plan…**: say what the program does in plain words, a step to a sentence or a line, with a
  line indented under the one it is a part of. Select a plan written as a comment first, and it is the plan;
  the lines go in its place, else at the cursor. `def-phrase plan` writes each step as the phrases say it
  (`it` and `them` are the last thing named), and a panel beside the file shows a card for each step: its
  lines, which you can change, whether the compiler reads them in the file, and the phrases closest to
  it, each with what it does and an example, to use instead. A step the compiler stops at says what it
  said, and the steps after it are checked without it. **Write into FILE** writes the steps that are
  ticked, with the resources they need; the lines say what they do, so the plan is kept as comments
  only if you tick **Keep the plan as comments**. A step no phrase says stays a comment. It needs
  def-phrase-lib v0.18.0 or later.

  Or write the plan as a comment in the file (its lines, with `---` under them), with an empty line
  after it, and press **Ctrl+Space** in it
  (or on the empty line below it): **Write this plan** writes the lines in place of the plan, with the
  resources they need, and shows them before you take it (a step no phrase says stays a comment, with
  the phrases closest to it); **Open this plan in the panel…** opens it in the panel. The plan can be
  said as you would say it (`I give two inputs, one is the height and the other one is the weight, and
  I want you to calculate the BMI`). For a step no phrase says, it proposes a new word and the line that
  uses it, and a value it works out that nothing after uses is said. From the BMI plan above it writes:

  ```
  def[literal BMI] BMI of HEIGHT and WEIGHT
      describe how you want to calculate BMI
      --------------------------------------

  ask for height
  ask for weight
  bmi is BMI of height and weight
  say "The BMI is: " bmi
  ```

  The new word's body is what is left to say: write in its place how it is worked out, in words (`the
  weight divided by the height squared`), and **Ctrl+Space** there writes its lines, with the def's places
  (`WEIGHT / HEIGHT squared`); a part it cannot write stays a comment, and **Ctrl+Space** on it goes on,
  until the program is whole. With GitHub Copilot signed in, **Ctrl+Space** there also offers Copilot's
  lines. A step no phrase says and no new word is proposed for is tried as written, then, with Copilot,
  written by it from the step's words; the compiler checks each, and one it does not read stays a comment.
  This needs def-phrase-lib v0.24.0 or later; with an earlier one, the new word is a comment, and
  **Ctrl+Space** on its `def` line, **Define**, writes it.

  With GitHub Copilot signed in, **Ctrl+Space** on a plan also offers **Write this plan with Copilot…**:
  the plan panel, with what Copilot makes of the plan, said as you would say it (`take two points from
  user and show him the distance between them`). It is told the kernel's page (KERNEL.md), how the
  language reads and every phrase, read once from the library, then the requests that page answers, as if
  asked and answered before, and the file, and works out what is asked for, what is worked out and
  what is said, whatever the words. It writes the whole program, each new word whole, with a comment and
  an example (a square root it needs is a few lines of its own). One answer is taken, as a first
  draft: a program is not written whole in one go. The compiler checks it, and each part that does not
  read is left as a comment of its own words, a plan for you to write or to ask for again (what the
  compiler said of it is under the panel), with the parts that need it; an example that gives another
  value is said there too. The panel shows each new word as a `def` to describe in its body, with the body Copilot wrote, checked, to
  take instead, and the lines that use them. Describe a word in its body, in words, and **Ctrl+Space**
  there writes it in turn, the same way: a word that body needs goes over the def. This needs
  def-phrase-lib v0.24.0 or later for the page on the language (v0.26.0 for its requests); with an earlier
  one, Copilot is told only the phrases. It is meant for any Copilot model, a mini one too: the page and its
  requests say how. **def-phrase: Choose the Copilot model…** sets the one asked
  (`def-phrase.copilotModel`); without it, the first Copilot lists. When Copilot writes no lines, it is
  asked once more.

  The plan is easy to find: a file with only its `resources` shows **Write from a plan…** over its first
  empty line, a plan written as a comment at the end of a file shows **Write this plan** and **Open in the
  plan panel** over it (setting `def-phrase.planLens` turns these off), the right-click menu has **Write
  from a plan…**, and **Get Started: Start with def-phrase** walks through a new app, a plan and a run.
- **Check for updates**: looks for a newer def-phrase extension.

### Suggestions while typing

When a line has two words or more, the completion list starts with the line as the phrases would write
it: `say the sum of the numbers` lists `say sum of numbers`, and `add 3 to the list and then say the sum of it`
lists both steps together, then each. Taking one writes it in place of the line and adds the resources
it needs (the list says which). It asks `def-phrase find` with the line, so it needs the compiler and a
trusted workspace; setting `def-phrase.suggestLines` turns it off. `find` ranks the phrases with each
library package's standard find index (`find.index`, written by `def-phrase index --write`), so its
suggestions and the plan panel's closest phrases share the same vocabulary.

**Ctrl+Space** on a line of code ranks the phrases to what is typed there with `def-phrase find`
and the libraries' `find.index`: on `open a file` it offers `file PATH exists`, `text of file PATH`,
and the other ways to work with a file, not every phrase in the libraries. Each comes with its
places as tab stops, what it does and its examples, and the resource it needs is added when taken.
A word's other natural ways to say it are `def` lines stacked over the same body in its definition
(`an empty table`, `an empty object`, `an empty map`), so `find` lists each without a model.
When `find` has no phrase by the words typed (for example `beta is an empty widget`), setting
`def-phrase.suggestByMeaning` (off by default) lets Ctrl+Space ask the signed-in Copilot model to
pick from the installed phrases by meaning: it may pick `an empty table`, and taking it replaces
only `an empty widget`, keeping `beta is ` before it. A finder line that does not read in the file
(such as `delta is widget` for `delta is a widget`) counts as no match too, so the model fallback
can offer the defined phrase that does (`an empty table`, with the resources the whole line needs).
Picks are checked against the installed phrases and the compiler, cached per query, and a newer
keystroke cancels the request. Without Copilot or when the setting is off, Ctrl+Space is the same
deterministic `find` result. A plan step that has no phrase, or whose drafted line does not read,
also asks the model for installed phrases when the setting is on: each picked line is checked with
the compiler and its resources, and shown in the plan panel to take before making a new word. A
line the finder can write as a whole is offered first; statements, variables and names under `resources`
are listed as before.

### Reading

- **Hover on a phrase**: the phrase, what it does, how the compiler groups the line, and where it
  is defined. Ctrl+click goes there.

  ```
  A + B
  Whole numbers stay exact; a result too big for 64 bits stops with an error.
  a_var is (a_shared + 5)
  math.def:55
  ```

- **Hover on a word a phrase is given** (`green` in `MESSAGE in green`): which argument it fills,
  whether it is given as written (a place of a flag whose hook adds it to the kernel's
  `WORD["is its name"]`, as `[COLOR is its name]` does in the library), and the phrase's own card. Ctrl+click goes to the phrase, or for a
  color's name to where it is set (`self["colors"]["yellow"] is "33"`).

- **Colors** get a box before them, of two kinds:
  - **one you can edit**, before a hex color (`"#0dbc79"`, `#fff`, `#rrggbbaa`, in def-phrase text or a
    view's HTML and CSS): click it to pick another color, and its hex is written.
  - **one that only shows**, before a color's name: a name in a `colors` or `backgrounds` table
    (`self["colors"]["green"] is "32"`), or a word given as written to an argument called COLOR or
    BACKGROUND (`MESSAGE in green`, `" ?? " in white on blue`). A name is a word of the table, not a
    value to pick; its hover says where it is set. A terminal code in the table (30-37, 40-47, 90-97,
    100-107) shows as the terminal shows it; a name no table has shows its usual color.

- **Hover in a library file** also explains the lines under `resources`, the flags and arguments of a
  definition (a flag in brackets, such as `[ITEM is changed]`, says what the comment over its
  `flag` entry in the library says, and Ctrl+click goes there, so a new flag needs nothing new
  here; its own words are underlined solid and its places dotted), `words` and `hook` lines, the facts a def-phrase hook sets (`WORD["has its name"] is "NAME"`),
  `answers` lines (`answers int or float`, `answers +`, read through `[for SIGN in ...]`), and the
  names in C bodies, such as `dl_compare` or the macro `dl_overflows`.
- **Underlines** show a pattern: its own words solid, what fills it dotted.
- **Only what the file sees**: the extension asks `def-phrase words` which words the file's lines
  are read with, and `def-phrase read` how they are grouped. This needs a saved file in a trusted
  workspace, because asking loads the file and runs its libraries' hooks.
- **Errors in the Problems tab**: after a file is opened or saved, the extension asks
  `def-phrase problems` and shows the error that stops the program on its line, with the compiler's own
  words. For a missing resource (`cannot read this line without the resource \`lib/language\``) a quick fix
  (`Ctrl+.`) adds it under `resources`, and one adds a chapter of a library that `package.txt` does not list. The compiler says one error at a time, so the next shows once that one is
  fixed. This needs a saved file in a trusted workspace, and a compiler that has `problems`.
- **Packages**: the extension reads the app's `package.txt` and `package.sum` itself, so `resources`,
  hover and Ctrl+click reach the chapters the app lists
  (`lib/math`), its own, and those of an app beside it (`bmi from ../bmi`).
- **package.txt and package.sum**: colored, with hover on every word (what `start`, `from` and
  `replace` mean, and where a book or a chapter is kept or whether it is installed), Ctrl+click on the start file,
  book or chapter to open it, and completion of the line words.
- **Blocks of html, css and javascript**: `{name}` in a block of `html` shows what fills it in. A
  part the page has the server put in (`{style}`) leads to the line that replaces it
  (`... with "{style}" replaced by site style`) and to what that names. A field the browser fills
  from the answer (`{visits}`) leads to the `put ... in data at "visits"` that sends it. When
  nothing does either, the hover says so.
- **Comments**: a comment is plain lines with `---` under them, or `===` under what the file is
  (three marks are enough). **Ctrl+/** (Cmd+/ on a Mac) puts `---` under the selected lines, with
  an empty line over them when a line of code would join them; on a comment, it takes the `---`
  away. A line of code right over a comment joins it, and is colored
  as one.
- **Describe a def**: on the header of a `def` with no comment over it, or on the empty line over
  it, **Ctrl+Space** offers **Describe this def**: `def-phrase describe` drafts what it does, a line
  for each of its lines (`N * 2` is said `N times 2`), or the values it gives with an example, and
  writes it over the def with `---` under it. Say why it is there, and add an `Example:` when it has none. It needs def-phrase-lib v0.21.0 or later; with an older
  one, the item says so.
- **Colors**, including the C of `machine` and `cshared` bodies, and bodies in another language
  (HTML, CSS, JavaScript, …).
- **Hover and Ctrl+click** (or F12) on a phrase go to its definition and show its
  description: the comment right above it. They also work on variables, on a file under
  `resources`, on entry names (`shared` in `shared port is 8000`, `is always` in `buy-in is always 100`), on flags, on a language name, and on
  the language's own keys: entry kinds, the lines under an entry (`words`, `hook`), and `self`.
- **Find All References** (Shift+F12) on a phrase, variable or entry name lists every use of it
  in the workspace's `.def` files and the packages it lists, including the definition itself.
  The longest phrase that fits decides which def a use belongs to, as the compiler does.
- **IntelliSense** offers the phrases a file can see, with Tab between the arguments
  (`for each ▮ in ▯`), and also variables, statements, flags and files under `resources`.
- **Format Document** (Shift+Alt+F, or on save with `editor.formatOnSave`): tidies the
  layout, never what a line means. Indentation in spaces, one space between words
  (quoted text and comments as they are), a comment's `---` or `===` as wide as its widest line,
  no trailing spaces, no runs of empty lines.
  A body in another language goes one level under its def, formatted by VS Code's
  formatter for that language (HTML, CSS, JavaScript and JSON are built in).
- **Inside a body in another language**, hover and IntelliSense are that language's,
  as in a `.html`, `.css` or `.js` file.
- **Skills for an AI agent**: **def-phrase: Add the skills to this folder** puts three skills in
  the open folder, in `.github/skills` for Copilot's agent mode and in `.claude/skills` for Claude
  Code. An agent loads a skill when its task fits it:
  - `write-def-phrase`: writing or changing a program. It reads the language with
    `def-phrase index --models`, starts from the plan with `plan --json`, finds each step's phrase
    with `find`, checks that the line reads, makes a new word for a step no defined phrase says
    (see `new-word`), then checks with `problems` and `run`.
  - `new-word`: a `def` with its comment, example and body (and other real synonyms stacked over it), for a step no phrase says.
  - `fix-problems`: what `problems --json` says, fixed one problem at a time.

  Run the command again after an update: a skill is written only when it changed.

## Settings

| Setting | Is |
|---|---|
| `def-phrase.compiler` | the compiler: its full path; empty: `def-phrase/def-phrase` beside the file (for working on the compiler), else `def-phrase` on your PATH |
| `def-phrase.planLens` | show **Write this plan** over a plan at the end of a file, and **Write from a plan…** in a file with only its `resources` (on by default) |
| `def-phrase.suggestLines` | while a line is typed, list it as the phrases would write it (on by default) |
| `def-phrase.checkForUpdates` | look for a newer def-phrase on GitHub once a day (on by default) |
| `def-phrase.formatBodies` | Format Document formats bodies in other languages too (on by default) |
| `def-phrase: Pick colors…` | opens a panel with a color picker for every color, dark and light, and a Reset button each |
| `def-phrase.colors.dark.NAME`, `def-phrase.colors.light.NAME` | the colors, one setting per item for dark and light themes (`keyword`, `word`, `flag`, `operator`, `phrase`, `variable`, `string`, `number`, `comment`, `underlineWord`, `underlineArgument`), `#rrggbb`; the underlines also take a theme color id like `charts.blue`. Clear one to get the default back |

The colors work with light and dark themes. Your own
`editor.tokenColorCustomizations` replace them.

## Working on the extension

The extension knows no word of a library: it reads them. The flags of a word (`later`, `indented`,
`has its name`) say how it is written and colored and which place is a name, `not` says how a question
is denied, statements like `NAME is always VALUE` are offered from their own declaration, and a phrase
that a line writes another way (`until it QUESTION`) is in the chapter's `find.index`. What it does
know is what the kernel reads (`resources`, `given`, the facts of a word) and how a definition starts,
`def` and `machine`, because VS Code colors the C under it before any file is read.

Python 3 builds the `.vsix`; Node.js runs the tests. The extension runs the compiler that
`def-phrase.compiler` names, or the one on your PATH.

| File | Is |
|---|---|
| `extension.js` | connects everything to VS Code: commands, hover, Ctrl+click, Find All References, colors, IntelliSense, errors |
| `lib.js` | reads `.def` files: definitions, phrases, variables, libraries, references (no VS Code in it) |
| `help.js` | the hover help for library files: keys, facts and the names in C bodies |
| `plan.js` | the page of the plan panel (**Write from a plan…**): it shows and edits; the extension runs the compiler |
| `tests/` | Node tests for the reference finder, the grammar, hover help, and the commands (with a stand-in for VS Code) |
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

Then build and install the `.vsix` as above, and reload VS Code: **Developer: Reload Window**.

## License

[MIT](https://github.com/Pedram-A-Keyvani/def-phrase-editor/blob/main/LICENSE)
