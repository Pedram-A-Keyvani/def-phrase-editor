// What a hover underlines when the compiler cannot read the file: node --test tests/structure.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../lib');
const { indexText } = require('./declared.js');

const text = ['def say VALUE', '    VALUE', 'def A - B', '    A', 'def A + B', '    A', 'def NUMBER squared', '    NUMBER',
  'def square root of NUMBER', '    NUMBER'].join('\n');
const index = indexText('/nowhere/a.def', text);
const order = lib.defOrder(['/nowhere/a.def'], [index]);
const marked = (line, column) => {
  const shape = lib.structureAt(line, column, [index], order);
  const mark = (spans, ch) => { const out = Array(line.length).fill(' '); for (const [a, b] of spans) for (let i = a; i < b; i++) out[i] = ch; return out.join('').trimEnd(); };
  return [mark(shape.keywords, '-'), mark(shape.parts, '_')];
};

test('a value in brackets is the whole value of the phrase next to it, and the brackets around a phrase end its values', () => {
  const line = '    square root of ((X2 - X1) squared + (Y2 - Y1) squared)';
  assert.deepEqual(marked(line, 51), [' '.repeat(50) + '-------', ' '.repeat(40) + '_'.repeat(10)]);
  assert.deepEqual(marked(line, 30), [' '.repeat(30) + '-------', ' '.repeat(20) + '_'.repeat(10)]);
  assert.deepEqual(marked('say (a + b) squared', 13), [' '.repeat(12) + '-------', ' '.repeat(4) + '_'.repeat(8)]);
});

test('a formula as in mathematics: `²` and `√` are words of their own, and a subscript is part of a name', () => {
  const math = indexText('/nowhere/m.def', ['def A - B', '    A', 'def A + B', '    A', 'def NUMBER²', '    NUMBER', 'def √NUMBER', '    NUMBER'].join('\n'));
  const order = lib.defOrder(['/nowhere/m.def'], [math]);
  const line = '    √((X₂ - X₁)² + (Y₂ - Y₁)²)';
  const shape = column => lib.structureAt(line, column, [math], order);
  assert.deepEqual(shape(28), { keywords: [[28, 29]], parts: [[19, 28]] }, 'the last `²` squares `(Y₂ - Y₁)`');
  assert.deepEqual(shape(15), { keywords: [[15, 16]], parts: [[6, 15]] });
  assert.deepEqual(shape(4), { keywords: [[4, 5]], parts: [[5, 30]] }, '`√` takes all that follows');
  assert.equal(lib.wordAt(line, 8).text, 'X₂');
});

test('a place named after the word that makes it: what it is, and its parts', () => {
  const index = indexText('/nowhere/p.def', ['def point at X and Y', '    point is a new table', '    point["x"] is X', '    point["y"] is Y', '    point', '',
    'def distance from POINT1 to POINT₂', '    POINT₂["x"] - POINT1["x"]'].join('\n'));
  const made = lib.madeBy('POINT1', [index]);
  assert.equal(made.def.pattern, 'point at A0 and A1');
  assert.deepEqual(made.parts, ['x', 'y']);
  assert.deepEqual(lib.madeBy('POINT₂', [index]).parts, ['x', 'y']);
  assert.equal(lib.madeBy('SIZE', [index]), null, 'no word makes it');
  assert.equal(lib.madeBy('X', [index]), null);
});
