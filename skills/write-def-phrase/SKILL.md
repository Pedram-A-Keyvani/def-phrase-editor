---
name: write-def-phrase
description: Writes or changes a def-phrase program (a .def file) from a request said in plain words, a plan written as a comment, or a sentence to finish. Use it whenever a .def file is to be written or changed, or the person asks for a program in def-phrase. It reads the language from the compiler first, then checks every sentence with it.
---

# Writing def-phrase

def-phrase is a language whose words are phrases of plain English. It is not in your training data, and
nothing from another language reads in it. What it is, and every phrase there is, comes from the
compiler, for the library the app uses: read that, and write only with it.

The compiler is `def-phrase`. When it is not on the PATH, it is where the VS Code setting
`def-phrase.compiler` says. Run it in the folder of the app, the one with `package.txt`.

## 1. Read the language, once

    def-phrase index --models FILE

FILE is the .def file. It prints three pages, in this order:

- `KERNEL.md`, beside the compiler: what every language of def-phrase shares. It covers its four
  words (`resources`, `language`, `statement` and `mistake`), comments with `---` and `===` under them, a word's facts, and how a
  word is turned into C.
- `MODELS.md`, of the language `def` in the library (`grammar/def/MODELS.md`): how a program and a
  new word are written in it, how a sentence is grouped, where a comment goes, and the requests it
  answers, with what is written for each.
- Every phrase of every library the app uses, each under the resource it needs.

Read all of it before writing a sentence: KERNEL.md is what the rest is built on. When `index` cannot
run, read the two files themselves. Read them again only when the compiler or the app's library
changes.

## 2. Work out what is asked

Decide what the program is given (what it asks for), what it works out, and what it says. A person
says "take", "get" or "enter" for asking, "show", "tell" or "print" for saying, and "him" or "me" for
the user. Write it down as steps, one sentence each.

## 3. Find the phrase for each step

    def-phrase find "WORDS" FILE

It writes the sentence for WORDS as the phrases say it, and lists the phrases closest to them, each with
what it does, an example and its resource. Take a listed phrase wherever one says the step. When a
sentence is written already, `find` with it says whether it reads as it is, and offers it as a formula
(`√(a² + b²)`) when one says it.

    def-phrase plan "PLAN" FILE

drafts the whole plan at once, a step a sentence, and leaves a step no phrase says as a comment.
When the person gives only a plan, start here: `def-phrase plan --json "PLAN" FILE` gives each
step with its `found` sentences and the phrases closest to it. A step with `found: false` has no drafted
sentence yet: read its `phrases` list and try the step from an existing phrase (in the editor, the plan
panel also adds installed phrases by meaning when `def-phrase.suggestByMeaning` is on); make a new
word with the new-word skill only when no defined phrase says it.

A sentence `find` or `plan` writes is a guide, not proof that the phrases mean the step. Check it with
`def-phrase problems FILE`; if it does not read, or leaves out a word with no phrase to explain it
(such as `delta is object` for `delta is an object`), do not keep it. Read the `phrases` list or
run `find` again with other words from the step; if no defined phrase says it, make a new word with
the new-word skill rather than inventing a phrase or a word.

## 4. Write

- A sentence ends with a `.`, not with its line. What belongs to it comes after its `?` or `:`, one sentence beside it or several
  indented under it. `;` is "or else" between rules, `otherwise` last. It starts with a capital.
- Sentences that belong together share a line or a paragraph; an empty line comes between paragraphs.
- An app is a story and its chapters. The file it starts in has no `def`, only what happens, in order. Each new
  word goes in the chapter of its subject, a folder with a file of its name (`cards/cards.def`), and the story names it
  under `resources` (`cards`). Only a file on its own, with no `package.txt` that starts it, has its words over its story.
- `resources` is at the end of each file, with what that file
  uses indented under it, one name a line: `lib/grammar` first. When the
  compiler says a chapter is not listed in `package.txt`, run the `def-phrase add` line it gives.
- Every file has a comment at its top, and every `def` one over it, with an `Example:`.
- A word says what it needs, over its body, and what always holds of what it gives, under `Proofs:`. Look for such a question in
  each word that works out a number or chooses; one that `proofs` cannot show is taken out, and told to the person.
- A phrase is written as listed; a place in CAPITALS takes a value. Names are lower case.
- Each value is of a kind (a whole number, a text, a list, a table, …), and each phrase lists the kinds
  it is given and gives: take the phrase whose kinds fit. A thing of several parts is one table.
- Tell it as a story: a sentence that is done again has `until it ...` after it, never the same one written
  twice; no counter, flag or empty list to fill where a phrase says it (`count goes up by 1`, `each ... in`).
- A step no phrase says is a new word: use the new-word skill. One meaning has one phrase:
  a word is not said a second way beside the first.
- A comment is plain lines with a line of `---` under them, and an empty line over it; there is no
  `#` or `//`. What the file is goes at its top, with `===` under it.
- A line of `---` makes every line over it, back to an empty line, a comment, and the compiler never
  reads a comment. So `---` goes only under words meant for a person, never under a line of the
  program: under a `def` and its body, or an `ask for` line, it takes them out of the program.
- A step you cannot write with the phrases there are, or a new word, is left as a comment of its own
  words, in place of the line and of the lines that need its value. Do not make up a word, a name or a
  flag: a person writes it later. A program need not be whole.
- Do not change the library's files, the comments the person wrote, or sentences that read.

## 5. Check

    def-phrase problems FILE

It says nothing, and ends with 0, when every sentence reads. Otherwise it says the first problem, with
its line: use the fix-problems skill, and check again. It checks only lines that are not comments:
a file of comments says nothing too, so read the file again for lines of the program with `---`
under them. Then run it:

    def-phrase run FILE

giving it what it asks for on its input (`printf '3\n4\n' | def-phrase run FILE`), and see that it says
what was asked.

A program that runs is not finished yet. These two have to be right too:

    def-phrase check FILE
    def-phrase proofs FILE

`check` finds a word with no comment, a word told in the story, and sentences said twice: change the program until it says
`0 findings`, or say why one stays. `proofs` has to say `all proven`; when it adds that no def says what it proves, look again
for what always holds.

Say what you wrote, what you left as a comment and why, what the program said when it ran, and what `check` and `proofs` say.
