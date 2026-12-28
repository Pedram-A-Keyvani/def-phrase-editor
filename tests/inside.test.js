// A word written in the body of another: node --test tests/inside.test.js
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../lib.js');
const { formatText, libraryOf } = require('../format.js');
const { indexText, DECLARED, NAMES } = require('./declared.js');
const grammar = require('../syntaxes/def.tmLanguage.json');

const FILE = '/a.def';
const TEXT = `Greets.
-------
def greet NAME
    template the card
        Dear NAME,
          def of all: welcome.
    machine half of X
        given int, gives float
            return X / 2.0;
    def the end of A
        def last
            A + 1.
        Last.
    Say the card. Say half of 3.

def part NAME
    template the card
        Only NAME.
    Say the card.

Say the card.
`;
const languages = lib.languageNames([DECLARED, 'language template\n    hook body WORD\n        x\n', TEXT]);
const index = lib.indexText(FILE, TEXT, languages);
const at = said => { const [text, nth = 0] = [].concat(said); let n = -1; for (let k = 0; k <= nth; k++) n = index.lines.findIndex((l, i) => i > n && l.trim() === text); return n; };
const named = (n, column = index.lines[n].indexOf('the card') + 5) => lib.findDefinitions(index.lines[n], column, lib.seenAt(FILE, n, [index])).map(hit => hit.line);

test('it is a word of the file, in its own language', () => {
  assert.deepEqual(index.defs.map(def => [def.readable, def.language, def.line]).sort((a, b) => a[2] - b[2]), [
    ['greet NAME', 'def', 2], ['the card', 'template', 3], ['half of X', 'machine', 6], ['the end of A', 'def', 9], ['last', 'def', 10],
    ['part NAME', 'def', 15], ['the card', 'template', 16]]);
  assert.deepEqual([...index.bodyLines].sort((a, b) => a - b), [4, 5, 7, 8, 17]);
  assert.equal(lib.bodyLanguageAt(index, 5), 'template');
  assert.equal(lib.bodyLanguageAt(index, 8), 'machine');
  assert.equal(index.lines[4], '        Dear NAME,', 'its lines are as they are written');
});

test('only the word it is in sees it, and what is in that one', () => {
  assert.deepEqual(named(13), [3]);
  assert.deepEqual(named(18), [16]);
  assert.deepEqual(named(20), []);
  assert.deepEqual(named(3), [3], 'on its own line');
  assert.deepEqual(lib.findDefinitions(index.lines[12], 9, lib.seenAt(FILE, 12, [index])).map(h => h.line), [10]);
  assert.deepEqual(lib.findDefinitions('    Last.', 5, lib.seenAt(FILE, 13, [index])), []);
  assert.deepEqual(lib.seenAt('/b.def', 13, [index])[0].defs.map(d => d.line), [2, 15], 'no other file does');
});

test('its uses are in that word alone', () => {
  const card = index.defs.find(def => def.line === 3);
  assert.deepEqual(lib.referencesForPhrase(card, [index]).map(f => f.line), [3, 13]);
});

test('it is shown with its own lines', () => {
  assert.equal(lib.sourceOf(index, 3), 'template the card\n    Dear NAME,\n      def of all: welcome.');
  assert.equal(lib.headerOf(index, 2), 'def greet NAME');
  assert.equal(lib.headerOf(index, 3), 'template the card');
});

test('what the compiler says a file sees keeps it', () => {
  const kept = lib.keepSeen([index], [index], new Map([[FILE, new Map([[2, []], [15, []]])]]));
  assert.ok(kept[0].defs.some(def => def.line === 3));
});

test('a sentence is no word: a sign ends it, or nothing is under it', () => {
  for (const line of ['template is on.', 'template x:', 'template x'])
    assert.deepEqual(lib.wordsInside(['def f', '    ' + line, ...(line.endsWith(':') ? ['        Say 1.'] : []), '    Say 2.'], new Map(), languages), [], line);
  const row = ['def f', '    def a', '    def b', '        1.', '    A.'];
  assert.deepEqual(lib.wordsInside(row, new Map(), languages).map(w => [w.from, w.end]), [[1, 4]], 'two in a row share a body');
});

test('formatted: as at the margin, a level in', () => {
  const words = indexText('/w.def', NAMES + 'machine A + B\n    given value\nmachine say VALUE\n    given value\n');
  const formatted = text => formatText(text, languages, libraryOf([lib.indexText(FILE, text, languages), words]));
  const from = 'def greet  NAME\n  template   the card\n      Dear  NAME,\n        well.\n  def more N\n          N is a word.\n     n is N+1.\n     say n.\n  say the card.   say more 1.\n';
  const to = 'def greet NAME\n    template the card\n        Dear  NAME,\n          well.\n    def more N\n            N is a word.\n        n is N + 1.\n        Say n.\n    Say the card. Say more 1.\n';
  assert.equal(formatted(from), to);
  assert.equal(formatted(to), to);
  assert.equal(formatted(TEXT), TEXT);
});

test('colored: a body in its language ends where its indentation does', () => {
  const rule = grammar.repository['html-inside'];
  const begin = new RegExp(rule.begin).exec('    html the box');
  assert.ok(begin);
  const goes = new RegExp(rule.while.replace('\\1', begin[1]));
  assert.ok(goes.test('        <b>') && goes.test('') && !goes.test('    Say the box.'));
  assert.ok(!new RegExp(rule.begin).test('    html is on.'));
  assert.ok(new RegExp(grammar.repository['def-inside'].match).test('    def more N'));
});
