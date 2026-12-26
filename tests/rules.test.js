// The lines of lib/forms and lib/things that are written otherwise than their words are defined: rules with a
// full stop, `until it ...`, `each ... in ...`, and what `a size has width and height` makes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const lib = require('../lib.js');
const grammar = require('../syntaxes/def.tmLanguage.json');

const FORMS = [
  'machine[later RULE QUESTION] RULE when QUESTION', '    given value, bool', '        RULE;', '',
  'machine[later RULE, decides QUESTION, ends] RULE when QUESTION.', '    given value, bool', '        END(RULE);', '',
  'machine[later RULE, ends] otherwise RULE.', '    given value', '        END(RULE);', '',
  'machine[later STEP QUESTION, indented BODY] STEP until QUESTION BODY', '    given nothing, bool, nothing', '        STEP;', '',
  'machine[later MADE, ITEM has its name] MADE of each ITEM in ITEMS', '    given value, value, list', '        MADE;', ''].join('\n');
const forms = lib.indexText('/l/forms.def', FORMS);
const found = (line, at) => lib.findDefinitions(line, at, [forms]).map(d => d.line);

test('a rule is found with its full stop, and without', () => {
  assert.deepEqual(found('"child" when AGE < 1.5.', 9), [4]);
  assert.deepEqual(found('"child" when AGE < 1.5', 9), [0]);
  assert.deepEqual(found('otherwise "adult".', 2), [8]);
});

test('`until it` and `each` are found as a line says them', () => {
  assert.deepEqual(found('until it equals 0', 2), [12]);
  assert.deepEqual(found('say the price of each item in basket', 19), [16]);
});

test('a thing makes its phrases, where the file uses lib/things', () => {
  const line = 'an order has unit price and size', at = use => lib.indexText('/p/a.def', `${line}\n\nresources\n    lib/${use}\n`).defs.map(d => d.readable);
  assert.deepEqual(at('things'), ['an order with unit price UNITPRICE and size SIZE', 'the unit price of ORDER', 'the size of ORDER']);
  assert.deepEqual(at('tables'), []);
});

test('they are offered as they are written', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-rules-'));
  try {
    const main = path.join(root, 'main.def'), text = '"a" wh\n\nresources\n    forms\n';
    fs.writeFileSync(path.join(root, 'forms.def'), FORMS);
    fs.writeFileSync(main, text);
    const all = [lib.indexText(main, text), lib.indexText(path.join(root, 'forms.def'), FORMS)];
    const inserts = lib.completionsAt(all[0], 0, 6, all).map(i => i.insert);
    assert.ok(inserts.includes('when ${1:A1}.') && inserts.includes('when ${1:A1}'), inserts.join(' | '));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the full stop of a rule is colored, and one in a number is not', () => {
  const stop = new RegExp(grammar.repository.expression.patterns.find(p => p.name === 'keyword.control.finish.def').match);
  assert.ok(stop.test('"child" when AGE < 13.'));
  assert.ok(!stop.test('x is 1.5'));
});
