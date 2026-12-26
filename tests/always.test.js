// `NAME is always VALUE`: its colors, help, completions, and where a taken name comes from.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const lib = require('../lib.js');
const help = require('../help.js');
const grammar = require('../syntaxes/def.tmLanguage.json');

const STATEMENT = 'A name whose value never changes.\n---\nstatement always\n    words NAME is always VALUE\n';
const SHARED = 'A shared name.\n---\nstatement shared\n    words shared NAME\n';

test('its words are found where they are a statement, and only there', () => {
  const entries = [lib.indexText('/l/always.def', STATEMENT), lib.indexText('/l/shared.def', SHARED)].flatMap(i => i.entries);
  const said = line => lib.statementWordsIn(line, entries).map(w => line.slice(w.start, w.end));
  assert.deepEqual(said('buy-in is always 100'), ['is', 'always']);
  assert.deepEqual(said('shared total is 0'), ['shared']);
  for (const line of ['x is alwaysish 3', 'x is always', 'the door is always open', 'say "x is always y"', 'x is 3'])
    assert.deepEqual(said(line), [], line);
});

test('it is colored before the libraries are read', () => {
  const rule = grammar.repository.statement.patterns.filter(p => p.match).map(p => new RegExp(p.match)).find(r => r.test('buy-in is always 100'));
  assert.deepEqual([...rule.exec('buy-in is always 100')].slice(1), ['buy-in', 'is always']);
  for (const line of ['x is always', 'x is alwaysish 3', 'the door is always open', 'say "x is always y"', 'x is 3']) assert.ok(!rule.test(line), line);
});

function inFolder(files, run) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-always-'));
  try {
    for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(root, name), text);
    run(name => path.join(root, name), Object.entries(files).map(([name, text]) => lib.indexText(path.join(root, name), text)));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('it is offered on a new line and after a name, where the library has it', () => {
  const offered = (files, line) => {
    let said;
    inFolder({ 'main.def': line, ...files }, (at, all) => {
      said = lib.completionsAt(all[0], all[0].lines.length - 1, line.split('\n').pop().length, all).filter(i => /is always/.test(i.label)).map(i => [i.insert, i.start]);
    });
    return said;
  };
  const has = { 'always.def': STATEMENT };
  assert.deepEqual(offered(has, 'resources\n    always\nalw'), [['${1:name} is always ${2:value}', 0]]);
  assert.deepEqual(offered(has, 'resources\n    always\nbuy-in is al'), [['is always ${1:value}', 7]]);
  assert.deepEqual(offered(has, 'resources\n    always\nbuy-in is 1'), []);
  assert.deepEqual(offered(has, 'resources\n    always\nif x\n    y is al'), []); // it is a line of the program's own level
  assert.deepEqual(offered({}, 'buy-in is al'), []);
});

test('a name taken from another file is explained by the line that sets it', () => {
  inFolder({ 'main.def': 'resources\n    buy-in from limits\n    buy-in as fee from limits\n    total from limits\n',
    'limits.def': 'buy-in is always 7\n---\n\nbuy-in is always 100\nshared total is 0' }, (at, all) => {
    const said = help.explainAt(all[0], 1, 5, all);
    assert.match(said.markdown, /a name that is always one value, of limits\.\n\n`buy-in is always 100`/);
    assert.deepEqual(said.target, { file: at('limits.def'), line: 3 });
    assert.match(help.explainAt(all[0], 2, 15, all).markdown, /what this file calls `buy-in` of limits/);
    assert.match(help.explainAt(all[0], 3, 5, all).markdown, /a shared name of limits/);
  });
});
