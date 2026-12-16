const test = require('node:test');
const assert = require('node:assert');
const lib = require('../lib');

const L = '─', F = '═';

test('a comment is the lines just over a line drawn under them, back to an empty line or a line less indented', () => {
  const lines = ['What the file is.', F.repeat(3), '', 'use lib/console', '', 'Two times N.', 'Example: twice 3', '         → 6', L.repeat(3),
    'def twice N', '    N * 2', '', '    a note in the body', '    ' + L.repeat(3), '    N', 'say 1', 'a line right under code', L.repeat(3)];
  const comments = lib.commentsOf(lines);
  assert.deepEqual([...comments.keys()].sort((a, b) => a - b), [0, 1, 5, 6, 7, 8, 12, 13, 14, 15, 16, 17], 'the lines of code over the last comment join it');
  assert.deepEqual(lib.commentOver(lines, comments, 9), ['Two times N.', 'Example: twice 3', '         → 6']);
  assert.deepEqual(lib.commentOver(lines, comments, 14), ['a note in the body']);
  assert.deepEqual(lib.commentOver(lines, comments, 10), [], 'no drawn line just over it');
  const index = lib.indexText('/nowhere/t.def', lines.join('\n'));
  assert.equal(lib.descriptionOf(index, 9), 'Two times N.\nExample: twice 3\n         → 6');
  assert.ok(index.defs.some(d => d.line === 9), 'the word under it');
});

test('`---` or `===` typed under lines becomes a line drawn as wide as they are', () => {
  assert.equal(lib.drawnLineFor(['Two times N.', '---'], 1), L.repeat(12));
  assert.equal(lib.drawnLineFor(['What it is', 'and more of it.', '=='], 2), null, 'two marks are not enough');
  assert.equal(lib.drawnLineFor(['What it is', 'and more of it.', '==='], 2), F.repeat(15));
  assert.equal(lib.drawnLineFor(['def f', '    a note', '    ----'], 2), '    ' + L.repeat(6), 'at their indent');
  assert.equal(lib.drawnLineFor(['', '---'], 1), null, 'nothing over it');
  assert.equal(lib.drawnLineFor(['say 1', '--- x'], 1), null);
});

test('Ctrl+/ draws a line under the lines, with an empty line over them when one would join them; again, it takes it away', () => {
  const lines = ['say 1', 'say 2', 'say 3'];
  assert.deepEqual(lib.toggleComment(lines, 1, 2), [{ line: 2, insert: L.repeat(5) }, { line: 1, insert: '' }]);
  assert.deepEqual(lib.toggleComment(lines, 0, 1), [{ line: 1, insert: L.repeat(5) }]);
  assert.deepEqual(lib.toggleComment(['def f', '    say 1'], 1, 2), [{ line: 2, insert: '    ' + L.repeat(5) }], 'a line less indented over it stays apart');
  assert.deepEqual(lib.toggleComment(['say 1', '', 'a note', L.repeat(6), 'say 2'], 2, 3), [{ line: 3, remove: true }]);
  assert.deepEqual(lib.toggleComment(['', ''], 0, 2), []);
});

test('formatting leaves a comment as it is written', () => {
  const text = ['use lib/console', '', 'Says  it,   twice.', L.repeat(3), 'def   shout   X', '    say  X', ''].join('\n');
  assert.match(lib.formatText(text), /Says {2}it, {3}twice\.\n───\n/);
});
