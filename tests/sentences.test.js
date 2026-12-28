// Sentences: a dot ends one, not its line, so a line may tell several and one may take several lines.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const lib = require('../lib.js');
const { indexText } = require('./declared.js');

const said = line => lib.sentencesIn(line).map(s => s.text.trim());

test('a line is told apart into its sentences, each with its sign and at its column', () => {
  assert.deepEqual(said('Total is 0. Repeat 3 times: total is total + 1.5.'), ['total is 0.', 'repeat 3 times:', 'total is total + 1.5.']);
  assert.deepEqual(said('Say "One. Two." Say 1.'), ['say "One. Two." Say 1.'], 'a dot in a text ends nothing');
  assert.deepEqual(said('"child" when AGE < 13; "adult" otherwise.'), ['"child" when AGE < 13;', '"adult" otherwise.']);
  assert.deepEqual(said('def twice N. X'), ['def twice N. X'], 'a title is a line');
  const line = '    Total is 0. Say total.';
  for (const s of lib.sentencesIn(line)) assert.equal(line.slice(s.from, s.from + s.text.length).toLowerCase(), s.text.toLowerCase());
});

test('a capital starts a sentence; one that is a place stays', () => {
  assert.deepEqual(said('A new deck. A + B.'), ['a new deck.', 'A + B.']);
  assert.deepEqual(said('WEIGHT / HEIGHT. Say BMI.'), ['WEIGHT / HEIGHT.', 'say BMI.']);
  const line = 'Total is 0. Say total.';
  assert.equal(lib.plainLine(line), 'total is 0  say total ');
  assert.equal(lib.plainLine(line).length, line.length, 'every column stays');
});

test('what is typed is the sentence at the cursor, not its line', () => {
  const line = 'Total is 0. say the su Say 1.', at = 'Total is 0. say the su'.length;
  assert.equal(lib.writtenAt(line, at).from, 12);
  assert.deepEqual(lib.writtenAt('    Total is 0. ', 16), { from: 16, to: 16 }, 'after a dot, a new one');
  assert.deepEqual(lib.writtenAt('    say to', 10), { from: 4, to: 10 });
  assert.deepEqual(lib.inLine('    Total is 0. say it', 16, 22, ['Say total.']), ['Total is 0. Say total.'], 'the others stay');
});

test('each sentence of a line has its own phrases, names and definitions', () => {
  const text = 'def twice N\n    N * 2.\n\ndef say VALUE\n    VALUE.\n\nTotal is twice 2. Say twice total.\n';
  const index = indexText('/a.def', text), line = 'Total is twice 2. Say twice total.';
  const at = column => lib.findDefinitions(line, column, [index]).map(hit => [hit.readable, line.slice(...hit.range)]);
  assert.deepEqual(at(line.indexOf('Say')), [['say VALUE', 'Say']]);
  assert.deepEqual(at(line.lastIndexOf('twice')), [['twice N', 'twice']]);
  assert.deepEqual(at(line.indexOf('twice')), [['twice N', 'twice']]);
});

test('a problem is on the part of the line the compiler says', () => {
  const problem = lib.parseProblems(JSON.stringify([{ file: 'a.def', line: 1, message: 'no word fits it', uses: [], column: 13, letters: 5, note: null, rewrites: [] }]));
  assert.deepEqual([problem.from, problem.to], [12, 17]);
});

test('the colors of rules that share a line', () => {
  const index = indexText('/a.def', 'def the color code of COLOR\n    "32" when COLOR = "green"; "31" when COLOR = "red";\n    "" otherwise.\n');
  assert.deepEqual(lib.colorEntries([index]).map(e => [e.name, e.code]), [['green', '32'], ['red', '31']]);
});
