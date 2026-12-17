// The compiler's errors in the Problems tab: node --test tests/problems.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../lib');

test('a record of `def-phrase problems`: where, what, and the use lines that fix it', () => {
  const said = './hello.def\t3\tcannot read this line without `use lib/languages/def`\tuse lib/languages/def\n';
  assert.deepEqual(lib.parseProblems(said), {
    file: './hello.def', line: 2, message: 'cannot read this line without `use lib/languages/def`', fixes: ['use lib/languages/def'], rewrites: [],
  });
});

test('the JSON of `def-phrase problems --json`: the lines written another way that fix it', () => {
  const said = JSON.stringify([{ file: 'a.def', line: 6, text: 'x * 2', message: 'x is a word of the phrase', uses: [], column: 5, letters: 1, note: null,
    rewrites: [{ line: 5, text: 'def twice X' }, { line: 6, text: 'X * 2' }] }]);
  assert.deepEqual(lib.parseProblems(said), {
    file: 'a.def', line: 5, message: 'x is a word of the phrase', fixes: [], rewrites: [{ line: 4, text: 'def twice X' }, { line: 5, text: 'X * 2' }],
  });
  assert.equal(lib.parseProblems('[]\n'), null);
  assert.deepEqual(lib.parseProblems(JSON.stringify([{ file: 'a.def', line: 1, message: 'm', uses: ['use lib/a'] }])).rewrites, [], 'an older compiler says none');
});

test('the rewrites in place, each line keeping its indentation; none outside the lines allowed', () => {
  const text = 'use lib/math\n\ndef twice x\n    x * 2\n';
  const rewrites = [{ line: 2, text: 'def twice X' }, { line: 3, text: 'X * 2' }];
  assert.equal(lib.withRewrites(text, rewrites), 'use lib/math\n\ndef twice X\n    X * 2\n');
  assert.equal(lib.withRewrites(text, rewrites, 3, 4), null);
  assert.equal(lib.withRewrites(text, []), null);
  assert.equal(lib.withRewrites(text, [{ line: 3, text: 'x * 2' }]), null, 'nothing changed');
});

test('a record with two fixes, and one with none', () => {
  assert.deepEqual(lib.parseProblems('a.def\t5\tm\tuse lib/a|use lib/b\n').fixes, ['use lib/a', 'use lib/b']);
  assert.deepEqual(lib.parseProblems('a.def\t5\tno word fits\t\n').fixes, []);
});

test('nothing said: the program reads', () => {
  assert.equal(lib.parseProblems(''), null);
  assert.equal(lib.parseProblems('usage: def-phrase run [PROGRAM]\n'), null);
});

test('a use line goes after the last use', () => {
  assert.deepEqual(lib.useInsertion('use lib/console\nuse lib/forms\n\nsay 1\n', 'use lib/languages/def'), { line: 2, text: 'use lib/languages/def\n' });
});

test('with no use, after what the file is, and a blank line before code', () => {
  assert.deepEqual(lib.useInsertion('Hello.\nMore.\n======\nsay 1\n', 'use lib/console'), { line: 3, text: 'use lib/console\n\n' });
  assert.deepEqual(lib.useInsertion('Hello.\n======\n\nsay 1\n', 'use lib/console'), { line: 3, text: 'use lib/console\n\n' }, 'after the empty line under it');
  assert.deepEqual(lib.useInsertion('say 1\n', 'use lib/console'), { line: 0, text: 'use lib/console\n\n' });
  assert.deepEqual(lib.useInsertion('', 'use lib/console'), { line: 0, text: 'use lib/console\n' });
});
