// The compiler's errors in the Problems tab: node --test tests/problems.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../lib');

test('a record of `def-phrase problems`: where, what, and the use lines that fix it', () => {
  const said = './hello.def\t3\tcannot read this line without `use lib/languages/def`\tuse lib/languages/def\n';
  assert.deepEqual(lib.parseProblems(said), {
    file: './hello.def', line: 2, message: 'cannot read this line without `use lib/languages/def`', fixes: ['use lib/languages/def'],
  });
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
