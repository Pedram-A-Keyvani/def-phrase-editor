// Phrases that a line writes otherwise than their words are defined: rules with a full stop, `until it ...`,
// `each ... in ...`, and the phrases that a line like `a size has width and height` makes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const lib = require('../lib.js');
const { indexText, inLibrary } = require('./declared.js');
const grammar = require('../syntaxes/def.tmLanguage.json');

const FORMS = [
  'machine RULE when QUESTION\n        RULE is worked out later\n        QUESTION decides', '    given value, bool', '        RULE;', '',
  'machine RULE when QUESTION.\n        RULE is worked out later\n        QUESTION decides\n        ends the word', '    given value, bool', '        END(RULE);', '',
  'machine otherwise RULE.\n        RULE is worked out later\n        ends the word', '    given value', '        END(RULE);', '',
  'machine STEP until QUESTION BODY\n        STEP is worked out later\n        QUESTION is worked out later\n        BODY is under it', '    given nothing, bool, nothing', '        STEP;', '',
  'machine MADE of each ITEM in ITEMS\n        MADE is worked out later\n        ITEM is set', '    given value, value, list', '        MADE;', ''].join('\n');
const INDEX = 'phrase until it QUESTION BODY\ndefined STEP until QUESTION BODY\n\nphrase MADE each ITEM in ITEMS\ndefined MADE of each ITEM in ITEMS\n';
const forms = indexText(inLibrary('forms.def', FORMS, INDEX), FORMS);
const found = (line, at) => lib.findDefinitions(line, at, [forms]).map(d => d.line);

test('a rule is found with its full stop, and without', () => {
  assert.deepEqual(found('"child" when AGE < 1.5.', 9), [6]);
  assert.deepEqual(found('"child" when AGE < 1.5', 9), [0]);
  assert.deepEqual(found('otherwise "adult".', 2), [13]);
});

test('`until it` and `each` are found as a line says them', () => {
  assert.deepEqual(found('until it equals 0', 2), [19]);
  assert.deepEqual(found('say the price of each item in basket', 19), [26]);
});

test('the phrases a line of the program makes are those the compiler lists, also while the file is changed', () => {
  const text = 'a size has width\n\nsay the width of floor\n', listed = 'a size with width WIDTH\t/p/a.def\t1\nthe width of SIZE\t/p/a.def\t1\nsay VALUE\t/p/other.def\t4\n';
  const made = new Map(), index = indexText('/p/a.def', text);
  assert.deepEqual(index.defs, []);
  lib.rememberMade(made, [index], lib.parseWords(listed));
  const at = after => lib.withMade(indexText('/p/a.def', after), made).defs.map(d => [d.readable, d.line]);
  assert.deepEqual(at(text), [['a size with width WIDTH', 0], ['the width of SIZE', 0]]);
  assert.deepEqual(at('say 1\n' + text), [['a size with width WIDTH', 1], ['the width of SIZE', 1]]);
  assert.deepEqual(at('a size has height\n'), []);
});

test('the words that hold a program together are those whose flags or `answers` say so', () => {
  const words = indexText('/l/words.def', 'machine say VALUE\n    given value\n        SAY(VALUE);\n\nmachine both ONE and OTHER\n    given value, value, gives bool\n        return ONE;\n    Proofs:\n    Answers and.\n');
  const colored = line => lib.syntaxOn(line, [forms, words]).map(([a, b, steers]) => [line.slice(a, b), steers]);
  assert.deepEqual(colored('say 1 when both a and b'), [['when', true], ['both', false], ['and', false]]);
  const choice = indexText('/l/if.def', 'machine if QUESTION THEN otherwise ELSE\n        THEN is under it\n        ELSE is under it\n        QUESTION decides\n    given bool\n        if (QUESTION) THEN else ELSE\n');
  assert.deepEqual(lib.syntaxOn('    otherwise', [choice]), [[4, 13, true]], 'a line of its own, between its blocks');
  assert.deepEqual(lib.phrasesIn('say 1 when a', [forms, words]), [[0, 3]]);
});

test('they are offered as they are written', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-rules-'));
  try {
    const main = path.join(root, 'main.def'), text = '"a" wh\n\nresources\n    forms\n';
    fs.writeFileSync(path.join(root, 'forms.def'), FORMS);
    fs.writeFileSync(main, text);
    const all = [indexText(main, text), indexText(path.join(root, 'forms.def'), FORMS)];
    const inserts = lib.completionsAt(all[0], 0, 6, all).map(i => i.insert);
    assert.ok(inserts.includes('when ${1:A1}.') && inserts.includes('when ${1:A1}'), inserts.join(' | '));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the sign that ends a sentence is colored, and one in a number is not', () => {
  const stop = new RegExp(grammar.repository.expression.patterns.find(p => p.name === 'punctuation.terminator.def').match);
  assert.ok(stop.test('"child" when AGE < 13.'));
  assert.ok(stop.test('Say 1. Say 2') && stop.test('"child" when AGE < 13; otherwise') && stop.test('Otherwise:'));
  assert.ok(!stop.test('x is 1.5'));
});
