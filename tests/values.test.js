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

test('the start of a word may have a capital, and a sentence that begins as one stays a sentence', () => {
  const lines = 'Def the size of THING\nDef THING in all\n    Def half\n        THING.\n    Half.\n\nDef is 3.\n\nResources\n    lib/lists\n'.split('\n');
  const index = lib.indexText('/app/capital.def', lines.join('\n'));
  assert.deepEqual(index.defs.map(def => def.readable).sort(), ['THING in all', 'half', 'the size of THING']);
  assert.deepEqual([...index.definitionLines].sort(), [0, 1, 2]);
  assert.deepEqual(index.resources.names.map(one => one.name), ['lib/lists']);
  const { repository } = require('../syntaxes/def.tmLanguage.json');
  const def = new RegExp(repository.def.match), inside = new RegExp(repository['def-inside'].match);
  assert.ok(def.test(lines[0]) && inside.test(lines[2]) && !def.test('Def is 3.') && def.test('def twice N'));
});

test('a word with two `for each` is one for each pair', () => {
  const facts = new Map([['one for each', ['UNIT SIZE in [cm 1, m 100]', 'OTHER in [mm, km]']]]);
  assert.deepEqual(lib.familyOf(facts), { names: ['UNIT', 'SIZE', 'OTHER'], items: [['cm', '1', 'mm'], ['cm', '1', 'km'], ['m', '100', 'mm'], ['m', '100', 'km']] });
  assert.equal(lib.familyOf(new Map()), null);
});

test('what is said of a word may go on in the next line, when its list is not closed', () => {
  const flags = "statement for each NAMES in ITEMS\n    hook define WORD\n        WORD[\"one for each\"] is \"NAMES in ITEMS\".\n", languages = lib.languageNames([flags]);
  const index = lib.indexText('/app/pets.def', 'def a KIND here\n        For each KIND in [cat,\n        dog].\n    KIND.\n', languages);
  assert.deepEqual(index.defs.map(def => def.readable), ['a cat here', 'a dog here']);
  assert.deepEqual([...index.titled.keys()], [1, 2]);
});
