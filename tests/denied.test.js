// A question denied in its own words, as `not` of lib/logic says: `is not known`, `does not contain`.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const lib = require('../lib.js');
const { indexText } = require('./declared.js');

const WORDS = ['def NAME is known', '    true', '', 'def TEXT contains PART', '    true', '', 'def ONE carries OTHER', '    true', '', 'def ONE matches OTHER', '    true', '',
  'def TABLE has KEY', '    true', '', 'def the values A and B are alike', '    true', '', 'def file PATH exists', '    true', '',
  'machine NAME is VALUE\n        NAME is set', '    given value', '        SET(NAME, VALUE);', ''].join('\n');
const words = indexText('/l/words.def', WORDS);
const found = (line, word) => lib.findDefinitions(line, line.indexOf(word), [words]).map(d => d.readable);

test('a denied question is found as the question', () => {
  for (const [line, word, readable] of [['say 1 when job is not known', 'known', 'NAME is known'], ['say 1 when job is not known', 'not', 'NAME is known'], ['say text does not contain "a"', 'contain', 'TEXT contains PART'],
    ['say a does not carry b', 'does', 'ONE carries OTHER'], ['say a does not match b', 'match', 'ONE matches OTHER'], ['say t does not have "a"', 'have', 'TABLE has KEY'],
    ['say the values 1 and 2 are not alike', 'alike', 'the values A and B are alike'], ['say file "a" does not exist', 'exist', 'file PATH exists']])
    assert.deepEqual(found(line, word), [readable], line);
});

test('the question itself is found as before, and a name is not denied', () => {
  assert.deepEqual(found('say job is known', 'known'), ['NAME is known']);
  assert.deepEqual(found('say text contains "a"', 'contains'), ['TEXT contains PART']);
  assert.deepEqual(found('say a does carry b', 'carry'), []);
  assert.deepEqual(found('done is not ready', 'not'), []);
});

test('it is colored as one phrase', () => {
  const line = 'say text does not contain "a"';
  assert.deepEqual(lib.phrasesIn(line, [words]).map(([a, b]) => line.slice(a, b)), ['does not contain']);
});

test('it is offered once `not` is begun', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-denied-'));
  try {
    const main = path.join(root, 'main.def');
    fs.writeFileSync(path.join(root, 'words.def'), WORDS);
    const offered = line => {
      const text = `${line}\n\nresources\n    words\n`;
      fs.writeFileSync(main, text);
      const all = [indexText(main, text), indexText(path.join(root, 'words.def'), WORDS)];
      return lib.completionsAt(all[0], 0, line.length, all).filter(i => / not /.test(i.insert));
    };
    const is = offered('say 1 when job is n').find(i => i.insert === 'is not known');
    assert.equal(is.start, 'say 1 when job '.length);
    const inserts = offered('say 1 when text does not c').map(i => i.insert);
    assert.ok(inserts.some(i => /^does not contain \$\{1:/.test(i)) && inserts.some(i => /^does not carry /.test(i)), inserts.join(' | '));
    assert.ok(!offered('say 1 when job is n').some(i => /^is not \$/.test(i.insert)));
    assert.deepEqual(offered('say 1 when job is k'), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
