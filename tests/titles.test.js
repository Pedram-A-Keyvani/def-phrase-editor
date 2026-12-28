// What is said of a word, over its body, and what is proven of it, under `Proofs:`
const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../lib.js');
const help = require('../help.js');
const { DECLARED, indexText } = require('./declared.js');

const flags = indexText('/l/flags.def', ['A line may leave NAME out.', '---', 'statement NAME is VALUE when left out', '    hook define WORD', '        WORD["left out"] is "NAME is VALUE"', '',
  'statement NAMES is under it', '    hook define WORD', '        add "NAMES" to WORD["indented"]'].join('\n'));
const lines = ['def AMOUNT pounds REST', 'def AMOUNT quid REST', '        REST is 0 when left out', '        REST is less than 100', '    a comment', '    ---',
  '    AMOUNT * 100 + REST', '    Proofs:', '    the result is at least 0', '', 'machine go on CAN', '        CAN is under it', '    given int', '        CAN;', '    Proofs:', '    CAN is at least 0', '', 'def twice N', '    N * 2', '    '];
const declared = indexText('/l/declared.def', DECLARED);
const index = lib.indexText('/l/t.def', lines.join('\n'), lib.languageNames([DECLARED, flags.lines.join('\n')]));
const all = [index, flags, declared];

test('what is further in than the body is said of each phrase over it', () => {
  assert.deepEqual(index.defs.map(d => d.pattern), ['A0 pounds A1', 'A0 pounds', 'A0 quid A1', 'A0 quid', 'go on', 'twice A0']);
  assert.deepEqual([...index.titled].map(([n, t]) => [n, t.part, t.title, t.header]), [
    [2, 'flags', false, 0], [3, 'needs', false, 0], [7, 'proofs', true, 0], [8, 'proofs', false, 0],
    [11, 'flags', false, 10], [14, 'proofs', true, 10], [15, 'proofs', false, 10]]);
});
test('a flag about a sign takes a sign: a question with `is` is a need', () => {
  const sign = 'statement SIGN is NAME\n    hook define WORD\n        add "SIGN is NAME" to WORD["signs"]\n';
  const now = lib.indexText('/l/s.def', 'def NUMBERⁿ\n        ⁿ is N\n        NUMBER is positive\n    NUMBER\n', lib.languageNames([sign]));
  assert.deepEqual([...now.titled.values()].map(t => t.part), ['flags', 'needs']);
});
test('a loop at the start of a body is not said of the word', () => {
  const now = lib.indexText('/l/o.def', 'def all of N\n    for each ITEM in N\n        say ITEM\n', index.languages);
  assert.equal(now.titled.size, 0);
});
test('the card is around the lines under `Proofs:`, with their title', () => {
  assert.deepEqual(lib.proofsIn(index), [[7, 8], [14, 15]]);
  assert.deepEqual(lib.cardLines([[1, 3], [5, 5], [7, 8]]), { top: [1, 7], middle: [2], bottom: [3, 8], only: [5] });
});
test('only the C of a word in C is C', () => assert.deepEqual([...index.bodyLines], [12, 13]));
test('a comment stops at a line of its own indent', () => assert.deepEqual([...index.commentLines.keys()].sort(), [4, 5]));
test('what is said of a word is explained', () => {
  const on = (n, word) => help.explainAt(index, n, lines[n].indexOf(word), all);
  assert.match(on(7, 'Proofs').markdown, /what is under Proofs:/);
  assert.match(on(2, 'when').markdown, /flag\): A line may leave NAME out\./);
  assert.match(on(2, 'REST').markdown, /argument of `AMOUNT pounds REST`/);
  assert.match(on(3, 'REST').markdown, /argument of `AMOUNT quid REST`/);
});
test('the hover on a phrase shows what is said of it', () =>
  assert.equal(lib.headerOf(index, 0), lines.slice(0, 4).join('\n')));
test('the flags are offered over the body, and `Proofs:` in it', () => {
  const at = (n, text) => {
    const now = lib.indexText('/l/t.def', [...lines.slice(0, n), text, ...lines.slice(n + 1), '', ...flags.lines, '', ...DECLARED.split('\n').slice(-7), ''].join('\n'), index.languages);
    return lib.completionsAt(now, n, text.length, [now]).map(i => i.label);
  };
  assert.equal(at(3, '        RE')[0], 'NAME is VALUE when left out');
  assert.ok(!at(19, '    RE').includes('NAME is VALUE when left out'));
  assert.deepEqual(at(19, '    Pr').filter(l => l.endsWith(':')), ['Proofs:']);
});
test('formatting keeps what is said of a word where it is', () => {
  const text = 'html a page of N\n        N is under it\n    <p>x</p>\n\ndef twice N\n        N is at least 0\n    N * 2\n';
  assert.equal(lib.formatText(text, lib.languageNames([DECLARED, 'language html\n', flags.lines.join('\n')])), text);
});
test('a name that a def of another file sets is not offered', () => {
  const { NAMES } = require('./declared.js'), languages = lib.languageNames([DECLARED, NAMES]);
  const set = lib.indexText('/l/names.def', NAMES, languages), now = lib.indexText('/l/n.def', 'cost is 2\n', languages);
  const other = lib.indexText('/l/o.def', 'def the double of N\n    twin is N * 2\n    twin\n\nrate is 3\n', languages);
  assert.deepEqual([...lib.variableNames([now, other, set], now)], ['cost', 'rate']);
  assert.deepEqual([...lib.variableNames([now, other, set])], ['cost', 'twin', 'rate']);
});
