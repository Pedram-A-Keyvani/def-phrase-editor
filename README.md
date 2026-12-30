# def-phrase for VS Code

**Code like a story**, in VS Code: for programs in [def-phrase](https://github.com/Pedram-A-Keyvani/def-phrase).

- **Write in plain words.** Say what a sentence, or a whole program, should do, and it is written as phrases.
- **Read any sentence.** Hover on a phrase for what it does; Ctrl+click goes to it.
- **Run** a program with ▶, and see its errors where they are, with fixes.
- **Colors, completion, formatting** and Find All References, for the words of any library.

It works alone. With GitHub Copilot signed in, it can also write new words for you.

## Install

1. In VS Code, open Extensions, search for **def-phrase**, and choose **Install**.
2. When it says there is no def-phrase on your computer, choose **Install def-phrase…**, then **Run it in a terminal**.
3. Quit and open VS Code once.

New to the language? **Get Started: Start with def-phrase** makes a first app with you, and
[def-phrase](https://github.com/Pedram-A-Keyvani/def-phrase#read-in-this-order) says what to read.

<details>
<summary>Other ways to install, update and uninstall</summary>

From a terminal (on a Mac, first run **Shell Command: Install 'code' command in PATH** from the Command Palette):

```console
code --install-extension def-phrase.def-phrase
```

To uninstall:

```console
code --uninstall-extension def-phrase.def-phrase
```

Without the Marketplace, download the `.vsix` from the [latest release](https://github.com/Pedram-A-Keyvani/def-phrase-editor/releases/latest), and in
Extensions choose **… → Install from VSIX…**. Such an extension looks for a newer release on GitHub once a day; the setting
`def-phrase.checkForUpdates` turns that off.

For a newer def-phrase itself, choose **Install def-phrase…** again. The extension looks for it where the setting
`def-phrase.compiler` says, then beside the file's folder, on your PATH, and where the installer puts it.

</details>

## Write

### A sentence

- **As you type**, the list starts with the sentence as the phrases say it: `say the sum of the numbers` gives
  `Say the sum of numbers.` Taking it adds the resources it needs.
- **Ctrl+Space** ranks the phrases by what the sentence means: `open a file` offers `the text of file PATH`.
- **Write a line from words…** takes a sentence or a paragraph. On a line that does not read, the quick fix **Write this line
  another way…** does the same.

### A whole program

Write what it does as a comment, a step to a line, with `---` under it:

```
ask for the height and the weight
the bmi is the weight divided by the height squared
say the bmi rounded to 1 place
---------------------------------------------------
```

**Write this plan**, over it or with **Ctrl+Space**, writes the sentences in its place.

- `it` and `them` are the last thing named. A line indented under another is a part of it.
- A step no phrase says stays a comment, or becomes a new word for you to describe. Describe it in its body, in words, and
  press **Ctrl+Space** there.
- **Open in the plan panel** shows each step as a card: its lines, whether they read, and the closest phrases, to change before you
  write them into the file.

### A comment

- **Ctrl+/** makes the selected lines a comment, or takes the `---` away.
- **Ctrl+Space** on a `def` with no comment offers **Describe this def**, which drafts one.

### With GitHub Copilot

| To get | Do |
|---|---|
| a line written as you meant it | **Write a line from words…** |
| a new word for a line that does not read | its quick fix **Make a new word for this line with Copilot** |
| a word for a part of a line | select the part, then **Make a word for the selection with Copilot…** |
| a whole program | **Ctrl+Space** on a plan, then **Write this plan with Copilot…** |

- **The compiler checks each answer.** A part that does not read is left as a comment, for you to write or ask for again.
- **Copilot is sent** the language's pages, the phrases, and your file; for a word for a selection, only what you wrote for that
  word. Nothing is sent when it is not signed in.
- **Its answers**, as it gave them, are under View → Output → **def-phrase**. **Choose the Copilot model…** sets which one is asked.

### With an AI agent

**Add the skills to this folder** puts three skills in `.github/skills`, for Copilot's agent mode, and `.claude/skills`, for Claude Code:
`write-def-phrase`, `new-word` and `fix-problems`. Run it again after an update.

## Read

- **Hover** on a phrase says what it does, how the sentence is grouped, and where it is defined. It also works on names, places, flags,
  resources, `package.txt`, and the C of a `machine` word.
- **Ctrl+click** goes there, and **Shift+F12** finds every use.
- **Underlines** show a phrase: solid under its own words, dotted under what fills it.
- **A badge** at the end of a line under `Proofs:` says whether it is `proven`; hover on the line for why not.
  Of a word in C it is `taken as true` when only its C could show it, as the compiler does not read C.
- **Three dots** under a sentence mean that it uses a phrase whose needs nothing before it shows; hover on it for which.
- **A color** in a line has a box before it. Click the box of a hex color to change it.
- **HTML, CSS and JavaScript** in a word's body are colored, completed and formatted as in their own files. In HTML, `{name}` leads to
  what fills it in.
- **A word inside a word** is colored in its own language, and found and suggested only in the word it is in.
- **Format Document** gives a file its best look, never another meaning: capitals, spaces, indentation and empty lines, and a line
  wider than 100 letters breaks after a sentence, or before a word like `when`.

## Run and check

- **▶ Run this program** runs the app in a terminal, and offers to install the packages it misses.
- **Errors** show on their sentence when a file is opened or saved, one at a time. **Ctrl+.** adds a missing resource, chapter or package.
- **New app…**, **Add package…** and **Install packages** do what `def-phrase new`, `add` and `install` do.

Errors, grouping, proofs and what a file can see need a saved file in a trusted workspace, as asking the compiler runs the hooks of the
file's libraries.

## Settings

| Setting | Is |
|---|---|
| `def-phrase.compiler` | the compiler: its full path; empty: `def-phrase/def-phrase` beside the file (for working on the compiler), else `def-phrase` on your PATH |
| `def-phrase.planLens` | show **Write this plan** over a plan at the end of a file, and **Write from a plan…** in a file with only its `resources` (on by default) |
| `def-phrase.suggestLines` | while a line is typed, list it as the phrases would write it (on by default) |
| `def-phrase.suggestByMeaning` | when no phrase fits by its words, ask GitHub Copilot which of the listed ones means it (off by default) |
| `def-phrase.checkForUpdates` | look for a newer def-phrase on GitHub once a day (on by default) |
| `def-phrase.formatBodies` | Format Document formats bodies in other languages too (on by default) |
| `def-phrase: Pick colors…` | opens a panel with a color picker for every color, dark and light, and a Reset button each |
| `def-phrase.colors.dark.NAME`, `def-phrase.colors.light.NAME` | the colors, one setting per item for dark and light themes (`keyword`, `word`, `flag`, `operator`, `phrase`, `variable`, `string`, `number`, `comment`, `underlineWord`, `underlineArgument`, `proven`, `notProven`, `takenAsTrue`), `#rrggbb`; the underlines and the badges also take a theme color id like `charts.blue`. Clear one to get the default back |

The colors work with light and dark themes. Your own
`editor.tokenColorCustomizations` replace them.

## On GitHub

An extension for Chrome, Edge and Firefox gives the `.def` files on github.com these colors too:
[how to install it](https://github.com/Pedram-A-Keyvani/def-phrase-editor/blob/main/browser/README.md).

## Change it

To build the extension, or change it, see [WORKING.md](https://github.com/Pedram-A-Keyvani/def-phrase-editor/blob/main/WORKING.md); an AI agent
starts at [AGENTS.md](https://github.com/Pedram-A-Keyvani/def-phrase-editor/blob/main/AGENTS.md).

## License

[MIT](https://github.com/Pedram-A-Keyvani/def-phrase-editor/blob/main/LICENSE)
