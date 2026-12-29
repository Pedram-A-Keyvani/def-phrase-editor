# For AI agents

This is the VS Code extension of [def-phrase](https://github.com/Pedram-A-Keyvani/def-phrase). Plain JavaScript: no packages, no build step.

- [WORKING.md](WORKING.md) says which file does what, and how to test and build.
- What the language is comes from def-phrase:
  [KERNEL.md](https://github.com/Pedram-A-Keyvani/def-phrase/blob/main/KERNEL.md). The extension reads `.def` files and asks the compiler.

## Rules

1. **Refer to def-phrase only.** No library, and no word of one, is named here: read it from the `.def` files, or ask the compiler.
2. **`lib.js` knows nothing of VS Code**, so that a test needs no VS Code. `extension.js` joins the two.
3. **Never write into a file what the compiler does not read.** A part that does not read becomes a comment.
4. **Typing stays fast.** Nothing waits for the compiler: show what is known, and again when it answers. One compiler runs at a time.
   What it says of a sentence goes before anything read here, and `tests/right.test.js` compares the two.
5. The hover help has every fact of KERNEL.md: a test compares them.
6. The skills in `skills/` are what other agents read. Keep them short, and true for the newest compiler.

## Check

```console
node --test tests/*.test.js
```

Tests that need the compiler and a library look for them beside this folder, and are skipped when they are not there. For a new
version, change `version` in `package.json` and run `python3 build_vsix.py`.
