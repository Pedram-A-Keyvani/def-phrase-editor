// What the compiler has proven of each line, shown after it: node --test tests/proofs.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('module');
const lib = require('../lib.js');

test('what `def-phrase proofs` says of each line, in a few words', () => {
  const told = lib.parseProofs(['line 7: share AMOUNT among PEOPLE', '    line 12: `the result is at least 0` is proven', '    line 13: `the result > 1` is not proven: it can give `0`',
    '    line 8: `A / B` needs `not (B = 0)`, and nothing before it shows that', '    line 8: `C / B` needs `not (B = 0)`, and nothing before it shows that', '    with `A = B`',
    'line 20: half of A', '    line 24: `the result > 0` is proven', 'line 20: half of', '    line 24: `the result > 0` is proven',
    '/l/b.def, line 7: half of B', '    line 9: `the result > 0` is proven', "the program's lines", '    line 20: `share 1 among n` needs `n > 0`, and nothing before it shows that', 'line 30: twice N', '    line 34: `the result > N` is taken as true', 'taken as true: 1, of words in C, which the compiler does not read', 'not proven: 4', ''].join('\n'));
  const proven = { proof: true, shown: true, why: [] }, needs = (...why) => ({ proof: false, shown: false, why });
  assert.deepEqual([...told], [[11, proven], [12, { proof: true, shown: false, why: ['it can give 0'] }],
    [7, needs('needs not (B = 0), and nothing before it shows that')], [23, proven], [19, needs('needs n > 0, and nothing before it shows that')], [33, { proof: true, shown: true, taken: true, why: [] }]]);
});

const compiler = path.join(__dirname, '..', '..', 'def-phrase', lib.COMPILER);
const program = path.join(__dirname, '..', '..', 'def-phrase', 'tests', 'programs', 'result.def');
test('a proof says at its end whether it is proven, and a line that uses a word has a mark for what is not shown', { skip: !(fs.existsSync(compiler) && fs.existsSync(program)) && 'no def-phrase beside this folder' }, async () => {
  const lines = fs.readFileSync(program, 'utf8').split(/\r?\n/);
  const document = { uri: { fsPath: program, scheme: 'file', toString: () => program }, languageId: 'def-phrase', isDirty: false, lineCount: lines.length, getText: () => lines.join('\n'), lineAt: n => ({ text: lines[n] }) };
  const marks = [], badges = new Map();
  const editor = { document, setDecorations: (type, ranges) => { // the badges of a kind take the place of those before
    const label = type.after && type.after.contentText;
    if (label) badges.set(label, ranges.map(r => ({ line: (r.range || r).start, label, why: (r.hoverMessage || []).join('\n') })));
  } };
  const anything = () => {
    const thing = new Proxy(function () {}, { get: (target, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing, apply: () => thing, construct: () => thing });
    return thing;
  };
  const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });
  const stand = deep({
    Position: class { constructor(line, character) { this.line = line; this.character = character; } },
    Range: class { constructor(start, _, end) { this.start = start; this.end = end; } },
    Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } },
    DiagnosticSeverity: { Error: 0, Hint: 3 },
    languages: deep({ createDiagnosticCollection: () => ({ set: (uri, found) => marks.push(...found), delete: () => {}, dispose: () => {} }) }),
    window: deep({ visibleTextEditors: [editor], createTextEditorDecorationType: made => ({ ...made, dispose: () => {} }), createOutputChannel: () => ({ appendLine: () => {} }) }),
    workspace: deep({ isTrusted: true, textDocuments: [], workspaceFolders: [], findFiles: async () => [], getConfiguration: () => ({ get: (key, fallback) => key === 'compiler' ? compiler : key === 'checkForUpdates' ? false : fallback }) }),
  });
  const original = Module.prototype.require;
  Module.prototype.require = function (name) { return name === 'vscode' ? stand : original.apply(this, arguments); };
  delete require.cache[require.resolve('../extension')];
  const extension = require('../extension');
  Module.prototype.require = original;
  extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '0' } } });
  for (let wait = 0; wait < 100 && !(marks.length && badges.size === 3); wait++) await new Promise(done => setTimeout(done, 50));
  const drawn = [...badges.values()].flat();
  const at = (text, nth = 0) => drawn.filter(badge => lines[badge.line].trim().toLowerCase() === text + '.').sort((a, b) => a.line - b.line)[nth];
  assert.equal(at('the result is at most 100').label, 'proven');
  assert.equal(at('the result is at least 0', 3).label, 'not proven');
  assert.match(at('the result is at least 0', 3).why, /^it can give A - B/);
  const told = lib.parseProofs(require('node:child_process').execFileSync(compiler, ['proofs', program], { encoding: 'utf8' }));
  assert.deepEqual([...new Set(marks.map(m => m.range.start))].sort(), [...told].filter(([, line]) => !line.proof).map(([n]) => n).sort());
  assert.ok(marks.every(m => m.severity === 3 && /needs/.test(m.message)));
  assert.ok(drawn.every(({ line }) => told.get(line).proof), 'no other line has a badge');
});
