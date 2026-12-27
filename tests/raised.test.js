// Formulas as in mathematics: what is written raised (`x²`, `xⁿ⁺¹`), and signs around a value (`|x|`, `⌊x⌋`)
const assert = require('node:assert/strict');
const { test } = require('node:test');
const lib = require('../lib.js');

const math = lib.indexText('/l/formulas.def', ['def NUMBER²', '    1', '', 'def NUMBERⁿ', '    N', '', 'def |NUMBER|', '    1', '', 'def ⌊NUMBER⌋', '    1', '',
  'def NUMBER!', '    1', '', 'def ITEM ∈ LIST', '    1', '', 'def A ∩ B', '    1', ''].join('\n'));
const found = (line, sign) => lib.findDefinitions(line, line.indexOf(sign), [math]).map(d => d.readable);

test('what is raised is found: its very word first, then any', () => {
  assert.deepEqual(found('say x²', '²'), ['NUMBER²']);
  assert.deepEqual(found('say x¹⁰ + 1', '⁰'), ['NUMBERⁿ']);
  assert.deepEqual(found('say x²⁰', '²'), ['NUMBERⁿ']);
  assert.deepEqual(found('say xⁿ⁺¹', '⁺'), ['NUMBERⁿ']);
});

test('signs around, after and between values are found', () => {
  assert.deepEqual(found('say |x - 1|', '|'), ['|NUMBER|']);
  assert.deepEqual(found('say ⌊x⌋', '⌋'), ['⌊NUMBER⌋']);
  assert.deepEqual(found('say 5! + 1', '!'), ['NUMBER!']);
  assert.deepEqual(found('say 3 ∈ items', '∈'), ['ITEM ∈ LIST']);
  assert.deepEqual(found('say odd ∩ small', '∩'), ['A ∩ B']);
});

test('a name with something raised is the name alone', () => {
  assert.equal(lib.wordAt('say xⁿ', 4).text, 'x');
  assert.equal(lib.wordAt('say x₂²', 4).text, 'x₂');
});
