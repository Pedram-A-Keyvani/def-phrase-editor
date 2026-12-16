# Write from a plan

Say what the program does, a step to a sentence or a line, as a comment at the end of the file: the
lines, with a line drawn under them (type `---` and Enter, or select them and press **Ctrl+/**):

```def-phrase
ask for the height and the weight
the bmi is the weight divided by the height squared
say the bmi rounded to 1 place
if the bmi is more than 25, say too heavy
otherwise say fine
───────────────────────────────────────────────────
```

**Write this plan** over it, or **Ctrl+Space** in it, writes the lines in its place:

```def-phrase
ask for height
ask for weight
bmi is weight / height squared
say bmi rounded to 1 place
if bmi > 25
    say "too heavy"
otherwise
    say "fine"
```

`it` and `them` are the last thing named, and a line indented under another is a part of it. A step
no phrase says stays a comment, with the phrases closest to it: write that one yourself.
