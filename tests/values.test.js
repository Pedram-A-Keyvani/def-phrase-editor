// What is said inside a sentence and after it: the values a text holds, and the names after `, where`: node --test tests/values.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../lib');

const words = lib.indexText('/app/words.def', 'statement SENTENCE, told NAME as VALUE\n    hook line LINE\n        LINE["names"] is "NAME".\n\ndef the size of THING\n    THING.\n\ndef show VALUE\n    VALUE.\n');
const story = lib.indexText('/app/story.def', 'Show "It is {the size of box} big, {{not this}}, {box}".\n    Show half + third, told half as box / 2, and third as box / 3.\n');
const parts = (line, spans) => spans.map(([start, end]) => line.slice(start, end));

test('the values of a text are found, and `{{` is a sign', () => {
  assert.deepEqual(lib.valuesIn(story.lines[0]).map(one => one.text), ['the size of box', 'box']);
  assert.deepEqual(lib.valuesIn('Show box {not a text}.'), []);
});

test('a phrase in a text is one, before the compiler has said so', () => {
  const line = story.lines[0], at = line.indexOf('size');
  assert.ok(parts(line, lib.phrasesIn(line, [words, story])).includes('the size of'));
  assert.equal(lib.findDefinitions(line, at, [words, story])[0].readable, 'the size of THING');
  assert.deepEqual(parts(line, lib.variablesIn(line, new Set(['box']), [])), ['box', 'box']);
  assert.deepEqual(lib.findDefinitions(line, line.indexOf('big'), [words, story]), []);
});

test('a name after the sentence is one that the line sets, by the statement that says so', () => {
  const names = lib.namesAt(story, 1, [words, story]);
  assert.deepEqual([...names.keys()].sort(), ['half', 'third']);
  const line = story.lines[1];
  assert.deepEqual(parts(line, lib.statementWordsIn(line, lib.entriesIn([words, story])).map(one => [one.start, one.end])), ['told', 'as', 'and', 'as']);
});

test('a sentence that the compiler read another way is found by its pieces', () => {
  const reading = lib.parseReading('1\t0-4\t6-30\tshow VALUE\n1\t15-18,19-23,24-26\t27-30\tthe size of THING\n1\t=\tshow ("It is " the size of box)\tshow it\t0:1:0,5:1:5,6:1:5,13:1:12,15:1:13,30:1:28\n');
  const line = 'Show "It is {the size of box}".', moved = `Show 1. ${line}`;
  const found = lib.readingAt(reading, 3, moved, moved.indexOf('size'));
  assert.equal(found && found.phrase, 'the size of THING');
  assert.deepEqual(parts(moved, found.solid), ['the', 'size', 'of']);
  assert.equal(lib.readingAt(reading, 0, moved.replace('box', 'bag'), moved.indexOf('size')), null);
});
