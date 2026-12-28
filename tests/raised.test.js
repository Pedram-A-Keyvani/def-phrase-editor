// Formulas as in mathematics: a sign beside a place (`NUMBER²`, `√NUMBER`), or around one (`|x|`, `⌊x⌋`)
const assert = require('node:assert/strict');
const { test } = require('node:test');
const lib = require('../lib.js');
const { indexText, NAMES } = require('./declared.js');

const math = indexText('/l/formulas.def', ['def NUMBER²', '    1', '', 'def NUMBERⁿ', '    Phrase:', '    ⁿ is N', '    Body:', '    N', '', 'def |NUMBER|', '    1', '', 'def ⌊NUMBER⌋', '    1', '',
  'def √NUMBER', '    1', '', 'def NUMBER!', '    1', '', 'def ITEM ∈ LIST', '    1', '', 'def A₁ ∩ A₂', '    1', ''].join('\n'));
const found = (line, sign) => lib.findDefinitions(line, line.indexOf(sign), [math]).map(d => d.readable);

test('a sign beside a value is found, and is not a part of a longer one', () => {
  assert.deepEqual(found('say x²', '²'), ['NUMBER²']);
  assert.deepEqual(found('say (x + 1)² + 1', '²'), ['NUMBER²']);
  assert.deepEqual(found('say xⁿ', 'ⁿ'), ['NUMBERⁿ']);
  assert.deepEqual(found('say √x²', '√'), ['√NUMBER']);
  assert.deepEqual(found('say x²⁰', '²'), []);
  assert.deepEqual(found('say x¹²', '²'), []);
});

test('signs around, after and between values are found', () => {
  assert.deepEqual(found('say |x - 1|', '|'), ['|NUMBER|']);
  assert.deepEqual(found('say ⌊x⌋', '⌋'), ['⌊NUMBER⌋']);
  assert.deepEqual(found('say 5! + 1', '!'), ['NUMBER!']);
  assert.deepEqual(found('say 3 ∈ items', '∈'), ['ITEM ∈ LIST']);
  assert.deepEqual(found('say odd ∩ small', '∩'), ['A₁ ∩ A₂']);
});

test('a name with a sign beside it is the name alone', () => {
  assert.equal(lib.wordAt('say xⁿ', 4).text, 'x');
  assert.equal(lib.wordAt('say x₂²', 4).text, 'x₂');
  assert.equal(lib.wordAt('say φβ', 4).text, 'φβ');
});

test('a name with a sign in it is one word', () => {
  const file = indexText('/l/a.def', 'def NUMBERβ\n    1\n\nφβ is 2\nsay φβ\n');
  assert.equal(lib.wordAt('say φβ', 5).text, 'φβ');
  assert.deepEqual([...lib.variableNames([file, indexText('/l/names.def', NAMES)])], ['φβ']);
});
