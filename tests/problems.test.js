// The compiler's errors in the Problems tab: node --test tests/problems.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../lib');
const { indexText } = require('./declared.js');

test('a record of `def-phrase problems`: where, what, and the use lines that fix it', () => {
  const said = './hello.def\t3\tcannot read this line without the resource `lib/grammar`\tlib/grammar\n';
  assert.deepEqual(lib.parseProblems(said), {
    file: './hello.def', line: 2, message: 'cannot read this line without the resource `lib/grammar`', fixes: ['lib/grammar'], rewrites: [],
  });
});

test('the JSON of `def-phrase problems --json`: the lines written another way that fix it', () => {
  const said = JSON.stringify([{ file: 'a.def', line: 6, text: 'x * 2', message: 'x is a word of the phrase', uses: [], column: 5, letters: 1, note: null,
    rewrites: [{ line: 5, text: 'def twice X' }, { line: 6, text: 'X * 2' }] }]);
  assert.deepEqual(lib.parseProblems(said), {
    file: 'a.def', line: 5, message: 'x is a word of the phrase', from: 4, to: 5, fixes: [], rewrites: [{ line: 4, text: 'def twice X' }, { line: 5, text: 'X * 2' }],
  });
  assert.equal(lib.parseProblems('[]\n'), null);
  assert.deepEqual(lib.parseProblems(JSON.stringify([{ file: 'a.def', line: 1, message: 'm', uses: ['lib/a'] }])).rewrites, [], 'an older compiler says none');
});

test('the rewrites in place, each line keeping its indentation; none outside the lines allowed', () => {
  const text = 'def twice x\n    x * 2\n\nresources\n    lib/math\n';
  const rewrites = [{ line: 0, text: 'def twice X' }, { line: 1, text: 'X * 2' }];
  assert.equal(lib.withRewrites(text, rewrites), 'def twice X\n    X * 2\n\nresources\n    lib/math\n');
  assert.equal(lib.withRewrites(text, rewrites, 1, 2), null);
  assert.equal(lib.withRewrites(text, []), null);
  assert.equal(lib.withRewrites(text, [{ line: 1, text: 'x * 2' }]), null, 'nothing changed');
});

test('a record with two fixes, and one with none', () => {
  assert.deepEqual(lib.parseProblems('a.def\t5\tm\tlib/a|lib/b\n').fixes, ['lib/a', 'lib/b']);
  assert.deepEqual(lib.parseProblems('a.def\t5\tno word fits\t\n').fixes, []);
});

test('nothing said: the program reads', () => {
  assert.equal(lib.parseProblems(''), null);
  assert.equal(lib.parseProblems('usage: def-phrase run [PROGRAM]\n'), null);
});

test('a resource goes after the last one, under its indentation', () => {
  assert.deepEqual(lib.useInsertion('say 1\n\nresources\n\tlib/console\n\tlib/forms\n', 'lib/math'), { line: 5, character: 0, text: '\tlib/math\n' });
  assert.deepEqual(lib.useInsertion('say 1\n\nresources\n    lib/console', 'lib/math'), { line: 3, character: 15, text: '\n    lib/math\n' }, 'no line end after the last line');
  assert.equal(lib.withUses('resources\n    lib/console\n\nsay 1\n', ['lib/console', 'lib/math']), 'resources\n    lib/console\n    lib/math\n\nsay 1\n', 'a section at the top; what it has already is not added');
});

test('with no resources, they go in a section at the end of the file', () => {
  assert.equal(lib.withUses('Hello.\n======\n\nsay 1\n', ['lib/console', 'lib/math']), 'Hello.\n======\n\nsay 1\n\nresources\n    lib/console\n    lib/math\n');
  assert.equal(lib.withUses('say 1', ['lib/console']), 'say 1\n\nresources\n    lib/console\n');
  assert.equal(lib.withUses('say 1\n\n', ['lib/console']), 'say 1\n\nresources\n    lib/console\n');
  assert.equal(lib.withUses('', ['lib/console']), 'resources\n    lib/console\n');
});

test('the names of files are offered under `resources`, and only there', () => {
  const offered = (text, n) => lib.completionsAt(indexText('/nowhere/a.def', text), n, text.split('\n')[n].length, []).map(i => i.label);
  assert.ok(lib.underResources(['say 1', 'resources', '    lib/math', '    '], 3), 'a new line under it');
  assert.ok(!lib.underResources(['resources', '    lib/math', 'say 1', '    '], 3));
  assert.ok(!offered('resources\n    li', 1).includes('resources'));
  assert.ok(offered('res', 0).includes('resources'), 'the section itself, on a line of its own');
});

