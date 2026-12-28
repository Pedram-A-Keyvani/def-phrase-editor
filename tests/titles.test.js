// The parts of a def, each under its title: `Phrase:` its flags, `Body:` its lines, `Needs:` and `Proofs:` what holds before and after
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../lib.js');
const help = require('../help.js');
const { DECLARED, indexText } = require('./declared.js');

const flags = indexText('/l/flags.def', ['A line may leave NAME out.', '---', 'statement NAME is VALUE when left out', '    hook define WORD', '        WORD["left out"] is "NAME is VALUE"', '',
  'statement NAMES is under it', '    hook define WORD', '        add "NAMES" to WORD["indented"]'].join('\n'));
const lines = ['def AMOUNT pounds REST', 'def AMOUNT quid REST', '    Phrase:', '    REST is 0 when left out', '    Body:', '    a comment', '    ---', '    AMOUNT * 100 + REST',
  '    Needs:', '    REST is less than 100', '', 'def twice N', '    N * 2', '    '];
const declared = indexText('/l/declared.def', DECLARED);
const index = lib.indexText('/l/t.def', lines.join('\n'), lib.languageNames([DECLARED, flags.lines.join('\n')]));

test('the flags under `Phrase:` hold for each phrase over the body', () => {
  assert.deepEqual(index.defs.map(d => d.pattern), ['A0 pounds A1', 'A0 pounds', 'A0 quid A1', 'A0 quid', 'twice A0']);
  assert.deepEqual([...index.titled].map(([n, t]) => [n, t.part, t.title, t.header]),
    [[2, 'flags', true, 0], [3, 'flags', false, 0], [4, 'body', true, 0], [8, 'needs', true, 0]]);
});
test('a comment stops at a title', () => assert.deepEqual([...index.commentLines.keys()].sort(), [5, 6]));
test('what is under a title is explained', () => {
  const on = (n, word) => help.explainAt(index, n, lines[n].indexOf(word), [index, flags, declared]);
  assert.match(on(2, 'Phrase').markdown, /what is under Phrase:/);
  assert.match(on(3, 'when').markdown, /flag\): A line may leave NAME out\./);
  assert.match(on(3, 'REST').markdown, /argument of `AMOUNT pounds REST`/);
  assert.match(on(8, 'Needs').markdown, /what is under Needs:/);
});
test('a line under `Needs:` is a line like any: its places are explained, and its phrase as `def-phrase read` has it', () => {
  const on = word => help.explainAt(index, 9, lines[9].indexOf(word), [index, flags, declared]);
  assert.match(on('REST').markdown, /argument/);
});
test('the flags are offered under `Phrase:`, and the titles in a body', () => {
  const at = (n, text) => {
    const now = lib.indexText('/l/t.def', [...lines.slice(0, n), text, ...lines.slice(n + 1), '', ...flags.lines, '', ...DECLARED.split('\n').slice(-24)].join('\n'), index.languages);
    return lib.completionsAt(now, n, text.length, [now]).map(i => i.label);
  };
  assert.deepEqual(at(3, '    RE'), ['NAME is VALUE when left out']);
  assert.deepEqual(at(13, '    Pr').filter(l => l.endsWith(':')), ['Phrase:', 'Body:', 'Needs:', 'Proofs:']);
});
test('a name that a def of another file sets is not offered', () => {
  const { NAMES } = require('./declared.js'), languages = lib.languageNames([DECLARED, NAMES]);
  const set = lib.indexText('/l/names.def', NAMES, languages), now = lib.indexText('/l/n.def', 'cost is 2\n', languages);
  const other = lib.indexText('/l/o.def', 'def the double of N\n    twin is N * 2\n    twin\n\nrate is 3\n', languages);
  assert.deepEqual([...lib.variableNames([now, other, set], now)], ['cost', 'rate']);
  assert.deepEqual([...lib.variableNames([now, other, set])], ['cost', 'twin', 'rate']);
});
