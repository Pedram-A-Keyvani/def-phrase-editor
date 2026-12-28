const test = require('node:test');
const assert = require('node:assert');
const lib = require('../lib');
const { indexText } = require('./declared.js');

const text = `self["colors"] is a new table
self["colors"]["green"] is "32"
self["colors"]["white"] is "37"
self["backgrounds"] is a new table
self["backgrounds"]["blue"] is ";44"

def TEXT in COLOR
    Phrase:
    COLOR is taken as written
    Body:
    TEXT

def TEXT in COLOR on BACKGROUND
    Phrase:
    COLOR is taken as written
    BACKGROUND is taken as written
    Body:
    TEXT

def TEXT shouted
    TEXT

say "hi" in green
say "hi" in white on blue
say "hi" in orange
say "green" shouted

resources
    lib/kernel as self`;
// the flag as a library declares it: its hook says its places are given as written
const flags = indexText('/nowhere/is-its-name.def', 'statement NAMES is taken as written\n    hook define WORD\n        add "NAMES" to WORD["is its name"]');
const index = indexText('/nowhere/a.def', text);
const order = lib.defOrder(['/nowhere/a.def'], [index]);
const line = n => index.lines.findIndex(l => l.startsWith(n));

test('a word given to an argument is found with its phrase', () => {
  const at = line('say "hi" in green');
  const found = lib.argumentAt(index.lines[at], index.lines[at].indexOf('green'), [index, flags], order);
  assert.strictEqual(found.name, 'COLOR');
  assert.strictEqual(found.written, true);
  assert.strictEqual(found.hit.text, 'def TEXT in COLOR');
});
test('the arguments of a def line', () => {
  assert.deepStrictEqual(lib.headerArguments('def[COLOR is taken as written] TEXT in COLOR on BACKGROUND', [flags]),
    [{ name: 'TEXT', written: false }, { name: 'COLOR', written: true }, { name: 'BACKGROUND', written: false }]);
});
test('a place is given as written when its flag\'s hook says so, whatever the flag is called', () => {
  const said = indexText('/nowhere/said.def', 'statement NAMES are said as written\n    hook define WORD\n        add "NAMES" to WORD["is its name"]');
  assert.deepStrictEqual(lib.headerArguments('def[COLOR BACKGROUND are said as written] TEXT in COLOR on BACKGROUND', [said]).map(a => a.written), [false, true, true]);
  // without the flag's entry nothing says so
  assert.deepStrictEqual(lib.headerArguments('def[COLOR is taken as written] TEXT in COLOR').map(a => a.written), [false, false]);
});
test('colors: the tables, and the words given to COLOR or BACKGROUND', () => {
  const found = lib.colorsIn(index, [index, flags], order).map(c => `${index.lines[c.line].slice(0, 12)}|${c.name}|${c.color}`);
  assert.deepStrictEqual(found.sort(), [
    'say "hi" in |blue|#2472c8', // its code behind the text
    'say "hi" in |green|#0dbc79', // the terminal's green, by its code 32
    'say "hi" in |orange|#ffa500', // no table has it: the color of its name
    'say "hi" in |white|#e5e5e5',
    'self["backgr|blue|#2472c8',
    'self["colors|green|#0dbc79',
    'self["colors|white|#e5e5e5',
  ].sort());
});
test('codes', () => {
  assert.strictEqual(lib.colorOfCode('1;31'), '#cd3131');
  assert.strictEqual(lib.colorOfCode(';107'), '#e5e5e5');
});
test('hex colors', () => {
  const hex = indexText('/nowhere/b.def', `not "#123456" in a comment
--------------------------
page is "<p style='color: #0dbc79'>hi</p>"
dim is "#fff8"
text is "&#123; #include #12345 #abcdefg"`);
  const found = lib.colorsIn(hex, [hex], new Map()).map(c => `${c.line}|${c.name}|${c.color}|${c.alpha.toFixed(2)}`);
  assert.deepStrictEqual(found, ['2|#0dbc79|#0dbc79|1.00', '3|#fff8|#ffffff|0.53']);
});
test('a word is a whole argument up to the next phrase, however the line is grouped', () => {
  const t = indexText('/nowhere/c.def', `def TEXT in COLOR
    Phrase:
    COLOR is taken as written
    Body:
    TEXT

def ACTION when QUESTION
    ACTION

say "hi" in green when 1 > 0
say "hi" in light green`);
  // no order: the editor cannot tell which phrase binds looser
  const at = (n, w) => lib.argumentAt(t.lines[n], t.lines[n].indexOf(w), [t, flags], new Map());
  assert.strictEqual(at(9, 'green').name, 'COLOR');
  assert.strictEqual(at(10, 'green'), null); // two words: `light green` is the argument
});
test('a bare word goes to the phrase that takes it as written', () => {
  const t = indexText('/nowhere/d.def', `def TEXT in COLOR on BACKGROUND
    Phrase:
    COLOR is taken as written
    BACKGROUND is taken as written
    Body:
    TEXT

def ACTION when QUESTION
    ACTION

say "hi" in red on white when 1 > 0`);
  const at = w => lib.argumentAt(t.lines[10], t.lines[10].indexOf(w), [t, flags], new Map()).name;
  assert.deepStrictEqual([at('red'), at('white')], ['COLOR', 'BACKGROUND']);
});
test('a word right after the phrase is its argument as written, when nothing says where it ends', () => {
  // no def for `when` here: nothing ends the argument after green
  const t = indexText('/nowhere/e.def', `def TEXT in COLOR
    Phrase:
    COLOR is taken as written
    Body:
    TEXT

say "hi" in green when 1 > 0`);
  const found = lib.colorsIn(t, [t, flags], new Map()).map(c => c.name);
  assert.deepStrictEqual(found, ['green']);
});

test('the names in the rules of a phrase about colors', () => {
  const rules = indexText('/nowhere/rules.def', `def the color code of COLOR
    "31" when COLOR = "red".
    otherwise "37".

def the background code of COLOR
    "44" when COLOR = "blue".

def the word for SIZE
    "31" when SIZE = "red".

def TEXT in COLOR on BACKGROUND
    Phrase:
    COLOR is taken as written
    BACKGROUND is taken as written
    Body:
    TEXT

say "hi" in red on blue`);
  const found = lib.colorsIn(rules, [rules, flags], lib.defOrder(['/nowhere/rules.def'], [rules])).map(c => `${c.line}|${c.name}|${c.color}|${rules.lines[c.line].slice(c.start, c.end)}`);
  assert.deepStrictEqual(found.sort(), ['17|blue|#2472c8|blue', '17|red|#cd3131|red', '1|red|#cd3131|red', '5|blue|#2472c8|blue']);
});
