const test = require('node:test');
const assert = require('node:assert');
const lib = require('../lib');

test('Ctrl+Space drafts what a def does on the empty line just over it, when no comment is over it', () => {
  const lines = ['use lib/math', '', 'def twice N', '    N * 2', '', 'naming def[level 2] NAME doubled', '    NAME * 2', 'say 1', '', 'Twice N.', '---', 'def again N', ''];
  assert.deepEqual(lib.describeTargetAt(lines, 1), { header: 2 });
  assert.deepEqual(lib.describeTargetAt(lines, 4), { header: 5 }, 'naming and facts in brackets');
  assert.equal(lib.describeTargetAt(lines, 2), null, 'on the header itself');
  assert.equal(lib.describeTargetAt(lines, 6), null, 'a line that is not empty');
  assert.equal(lib.describeTargetAt(lines, 8), null, 'no def under it');
  assert.equal(lib.describeTargetAt(lines, 12), null, 'the end of the file');
});

test('what describe drafted: its lines with --- under them, and the def', () => {
  const output = JSON.stringify({ phrase: 'twice N', line: 3, draft: 'gives N times 2\n---------------\n', steps: [{ step: 'gives N times 2', depth: 0, line: 4 }] });
  assert.deepEqual(lib.describedLines(output), { phrase: 'twice N', lines: ['gives N times 2', '---------------'], steps: 1 });
  assert.equal(lib.describedLines('`TEXT in COLOR` is made anew for each use'), null, 'an error is no draft');
  assert.equal(lib.describedLines(JSON.stringify({ draft: '' })), null);
});
