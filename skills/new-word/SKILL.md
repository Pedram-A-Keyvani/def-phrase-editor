---
name: new-word
description: Writes a new word of def-phrase, a def with its comment, a run example and its body, for what no listed phrase says. Use it when a step of a def-phrase program needs a word the libraries do not have, or a def's body is still a comment to write.
---

# A new word of def-phrase

Read the language first, as the write-def-phrase skill says (`def-phrase index --models FILE`).
There, KERNEL.md says what a comment is, MODELS.md says how a new word is written and how its lines
are grouped, and the list after them is every phrase its body may use. Look for a phrase with
`def-phrase find "WORDS" FILE` before writing a word: a word is written only where none says it.

## Its line

`def` and its phrase, nothing between them: words, with its places in CAPITALS, a word between two
places (`distance from A to B`, not `distance A B`). Capitals are how the compiler tells a place from
the words of the phrase: `def gap between low and high` is a word of five words and no places, and
`def gap between LOW and HIGH` takes two values. Only a flag goes in brackets after `def`, and only
one the page lists (`def[literal BMI] BMI of WEIGHT and HEIGHT`, for a word in capitals that is no place).

When the same word is naturally said another way, suggest each other way as its own header line
directly under the first, over the same shared body, with the same places in capitals and no blank
line between them:

```
What an empty list is.
Example: an empty list
         → []
---------------------
def an empty list
def an empty array
def an empty collection
    []
```

A real synonym that means exactly what it gives belongs there; a merely similar word or a phrase
that takes different places does not. Each line is a word of its own, so a program may write any of
them and `def-phrase find` lists each. A `machine` word with a C body takes another `machine` line
the same way; `def` and `machine` lines never share a body, and only the first line has flags.

## Its comment, over it

- One sentence: what it gives, with the units of its values.
- `Example:` and the word with values in its places; under it `         → ` and the value it gives.
- A line of `---` as long as the longest line of the comment, just over the `def`.

## Its body

Indented four spaces, right under its line: no `---` under the `def` or its body, which would make
them a comment. Its places are what it was given, and each is used; lower-case names are its own.
The value of its last line is what it gives. A word that chooses is told as rules, `VALUE when QUESTION.` one
under another and `otherwise VALUE.` last: the full stop ends the word there. A thing of several parts is said
once, `a size has width and height`, not built by hand; a list of what is said of each is `the width of
each size in sizes`, not a loop that fills one. It may use listed phrases, other new words, questions and
loops. A formula may be written as in mathematics, as the page says (`√((X₂ - X₁)² + (Y₂ - Y₁)²)`).

## Check it

    def-phrase problems FILE

reads every line. It does not run the example: run it yourself, with a copy of the file whose last
line is `say` and the example, through `def-phrase run`. When it gives another value, the body or the
example is wrong; work out which, and say so rather than changing the example to fit.

    def-phrase kinds FILE

says the kinds the compiler worked out for it, as `area of (int) and (int) gives int`: see that it
takes and gives the kinds you meant (MODELS.md says what each kind is).

    def-phrase describe LINE FILE

drafts the comment for the def at LINE from its body: a check that the body does what the comment says.

When you cannot write its body, leave the def's body as a comment saying what it works out, in words,
with `---` under it: a person writes it later.
