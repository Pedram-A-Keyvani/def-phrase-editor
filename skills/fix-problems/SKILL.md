---
name: fix-problems
description: Fixes a def-phrase program that does not compile, one problem at a time, from what the compiler says. Use it when `def-phrase problems` or `def-phrase run` reports a problem in a .def file, or the person asks why a sentence does not read.
---

# Fixing what does not read

    def-phrase problems --json FILE

says the problems of FILE, each with its file, its line and what is wrong, and the resources that would
fix it when there are any. Without `--json` it says them as `FILE LINE MESSAGE FIXES`, a tab between each.

- A sentence ends with a `.`; what belongs to it comes after its `?` or `:`; `;` is only between rules.
- Fix the first problem, then check again: a problem can come from one before it.
- Its `rewrites`, when there are any, are sentences written another way that fix it, each with its line
  and its text without the indentation: a `def` whose places are in small letters (`def twice x`)
  comes back with them in capitals, in its line and its body (`def twice X`, `X * 2`). A place is in
  capitals because that is how the compiler tells it from the words of the phrase. Write each line
  as given, keeping its indentation and its sign at the end.
- Read the message: it says what is wrong and how it is written. Do what it says, the way it says.
  A resource it names is added under the file's `resources`, at its end.
- The language is as `def-phrase index --models FILE` says (KERNEL.md, then MODELS.md, then the
  phrases), not as another language is: do not add brackets around values, `=`, `#` comments,
  `.` for parts, or words no phrase has.
- `def-phrase find "THE SENTENCE" FILE` writes it as the phrases say it, and lists the closest phrases.
- A name "not set before this" is set in a sentence before it (`total is 0`), unless it was meant as
  a word: then find the phrase it is part of.
- Keep the sentences that read, and what the person wrote. Do not change the library's files.
- Do not put `---` under a line to make a problem go away: the line becomes a comment, out of the
  program, and `problems` then says nothing about it.
- A part you cannot fix is left as a comment of its own words, with an empty line over it and `---`
  under it, with the lines that need its value: a person writes it later. Then the rest is checked.

Check until `def-phrase problems FILE` says nothing, and say what you changed and what you left.
