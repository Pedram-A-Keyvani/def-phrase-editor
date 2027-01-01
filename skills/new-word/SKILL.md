---
name: new-word
description: Writes a new word of def-phrase, a def with its comment, a run example and its body, for what no listed phrase says. Use it when a step of a def-phrase program needs a word the libraries do not have, or a def's body is still a comment to write.
---

# A new word of def-phrase

Read the language first, as the write-def-phrase skill says (`def-phrase index --models FILE`).
It says how a new word is written, how its sentences are grouped and what a comment is, and the list after them is every phrase its body may use. Look for a phrase with
`def-phrase find "WORDS" FILE` before writing a word: a word is written only where none says it.

## Its line

`def` and its phrase, nothing between them: words, with its places in CAPITALS, a word between two
places (`distance from A to B`, not `distance A B`). Capitals are how the compiler tells a place from
the words of the phrase: `def gap between low and high` is a word of five words and no places, and
`def gap between LOW and HIGH` takes two values. A flag goes right under the line,
eight spaces in, over the body, with a dot, and only one the page lists (`BMI is a word`, for a word in capitals that is no place).

One meaning has one phrase: `the largest of NUMBERS`, and no `biggest of` or `maximum of` beside it, so a
program says the same thing in the same words everywhere. A phrase that names a value starts with `the`
or `a`. Other words a person may ask for it with go in its comment, where `def-phrase find` reads them:

```
What an empty list is: an array or a collection with nothing in it yet.
Example: an empty list
         → []
-----------------------------------------------------------------------
def an empty list
    [].
```

## Its comment, over it

- One sentence: what it gives, with the units of its values.
- `Example:` and the word with values in its places; under it `         → ` and the value it gives.
- A line of `---` as long as the longest line of the comment, just over the `def`.

## Its body

Indented four spaces, right under its line: no `---` under the `def` or its body, which would make
them a comment. Its places are what it was given, and each is used; lower-case names are its own.
Each sentence ends with a dot, and the value of the last is what it gives. A word that chooses is told as rules, its last sentence:
`VALUE when QUESTION; VALUE when QUESTION; otherwise VALUE.`, the first that holds. To leave the word before that, `Finish with VALUE when
QUESTION.` A thing of several parts is said
once, `a size has width and height`, not built by hand; a list of what is said of each is `the width of
each size in sizes`, not a loop that fills one. It may use listed phrases, other new words, questions and
loops. A formula may be written as in mathematics, as the page says (`√((X₂ - X₁)² + (Y₂ - Y₁)²)`).

## What it needs and proves

- A value it does not work for is a need, over the body, eight spaces in: `PEOPLE is at least 1`. Or a question gives up:
  `No PEOPLE? Give up because "somebody has to pay".`
- What always holds of what it gives goes last, under `Proofs:`, a question each: `The result is at least 0.`
  `def-phrase proofs FILE` says whether it is shown. Take out one that is not, and tell the person.

## Where it goes

In the chapter of its subject, `bill/bill.def`, never in the file an app starts in. In a file on its own, it goes under what happens, over `resources`. A step or a text (`template`) that only one word
needs may go inside that word's body, with no comment of its own: only that word says it, and it has that word's places.

## Check it

    def-phrase problems FILE

reads every sentence. It does not run the example: run it yourself, with a copy of the file whose last
sentence is `say` and the example, through `def-phrase run`. When it gives another value, the body or the
example is wrong; work out which, and say so rather than changing the example to fit.

    def-phrase kinds FILE

says the kinds the compiler worked out for it, as `area of (int) and (int) gives int`: see that it
takes and gives the kinds you meant (the page says what each kind is).

    def-phrase describe LINE FILE

drafts the comment for the def at LINE from its body: a check that the body does what the comment says.

When you cannot write its body, leave the def's body as a comment saying what it works out, in words,
with `---` under it: a person writes it later.
