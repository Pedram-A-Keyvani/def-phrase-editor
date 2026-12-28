// `it did not work?`, a question about the line before it: a line of its own, found, explained and offered.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const lib = require('../lib.js');
const { indexText, inLibrary } = require('./declared.js');

const ERRORS = [
  'Stops here because of MESSAGE.', '---', 'machine give up because MESSAGE', '    given value', '        dl_fail(where, dl_shown(MESSAGE));', '',
  'Asks about the line before this one.', '---', 'machine STEP it did not work\n        STEP is worked out later', '    given nothing, gives bool', '        GIVE(!TRY(STEP));', '',
  'Runs STEP two times.', '---', 'machine STEP twice\n        STEP is worked out later', '    given nothing', '        STEP; STEP;', ''].join('\n');
const INDEX = 'phrase it did not work?\ndefined STEP it did not work\n';
const file = inLibrary('errors.def', ERRORS, INDEX), index = indexText(file, ERRORS);
const said = line => lib.phrasesIn(line, [index]).map(([start, end]) => line.slice(start, end));

test('the question is a phrase on a line of its own, as far in as it is', () => {
  for (const line of ['it did not work?', '    it did not work?', 'it did not work ?', 'it did not work']) assert.deepEqual(said(line), ['it did not work'], line);
  for (const line of ['say "it did not work?"', 'say 1 it did not work?', 'it did not work out?']) assert.deepEqual(said(line), [], line);
  assert.deepEqual(said('say 1 twice'), ['twice']); // a later place that comes first is not always the line before
});

test('its definition is found from any of its words', () => {
  for (const at of [0, 5, 13]) assert.deepEqual(lib.findDefinitions('it did not work?', at, [index]).map(d => [d.readable, d.line]), [['it did not work?', 8]]);
});

test('it is offered at the start of a line, with a line under it', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-story-'));
  try {
    fs.writeFileSync(path.join(root, 'errors.def'), ERRORS);
    fs.writeFileSync(path.join(root, 'find.index'), INDEX);
    const offered = line => {
      const main = path.join(root, 'main.def'), text = 'say 1\n' + line + '\n\nresources\n    errors\n';
      fs.writeFileSync(main, text);
      const all = [indexText(main, text), indexText(path.join(root, 'errors.def'), ERRORS)];
      return lib.completionsAt(all[0], 1, line.length, all).filter(i => /work/.test(i.label)).map(i => [i.label, i.insert, i.start]);
    };
    assert.deepEqual(offered('it d'), [['it did not work?', 'it did not work?\n    ${0}', 0]]);
    assert.deepEqual(offered('    it'), [['it did not work?', 'it did not work?\n    ${0}', 4]]);
    assert.deepEqual(offered('say it'), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('what `find` lists for it is written as it is', () => {
  const def = index.defs.find(d => d.asksBefore);
  assert.equal(lib.lineWithPhrase('it did', 'it did not work?', def), 'it did not work?');
  assert.equal(lib.phraseDefinition({ phrase: 'it did not work?', file, line: 8 }, [index])?.line, 8);
});
