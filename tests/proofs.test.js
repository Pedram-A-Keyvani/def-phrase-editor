// What the compiler knows of the lines under `Proofs:`, shown after each: node --test tests/proofs.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('module');
const lib = require('../lib.js');

test('what `def-phrase proofs` says of each line, in a few words', () => {
  const told = lib.parseProofs(['line 7: REST is less than 100', '    line 12: proved', '    line 14: checked while running',
    'line 8: the result is at least 0', '    proved', 'line 9: REST is at least 0', '    line 12: checked while running', 'line 20: N is at least 0', '    not used',
    '/l/b.def, line 7: B is at least 1', '    line 30: checked while running', ''].join('\n'));
  assert.deepEqual([...told], [[6, 'checked while running at line 14'], [7, 'proved'], [8, 'checked while running'], [19, 'not used yet']]);
});

const compiler = path.join(__dirname, '..', '..', 'def-phrase', lib.COMPILER);
const program = path.join(__dirname, '..', '..', 'def-phrase', 'tests', 'programs', 'result.def');
test('they are shown at the end of the lines', { skip: !(fs.existsSync(compiler) && fs.existsSync(program)) && 'no def-phrase beside this folder' }, async () => {
  const lines = fs.readFileSync(program, 'utf8').split(/\r?\n/);
  const document = { uri: { fsPath: program, scheme: 'file', toString: () => program }, languageId: 'def-phrase', isDirty: false, lineCount: lines.length, getText: () => lines.join('\n'), lineAt: n => ({ text: lines[n] }) };
  const providers = [];
  const anything = () => {
    const thing = new Proxy(function () {}, { get: (target, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing, apply: () => thing, construct: () => thing });
    return thing;
  };
  const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });
  const stand = deep({
    Position: class { constructor(line, character) { this.line = line; this.character = character; } },
    InlayHint: class { constructor(position, label) { this.position = position; this.label = label; } },
    languages: deep({ registerInlayHintsProvider: (selector, provider) => { providers.push(provider); return anything(); } }),
    window: deep({ visibleTextEditors: [], createOutputChannel: () => ({ appendLine: () => {} }) }),
    workspace: deep({ isTrusted: true, textDocuments: [], workspaceFolders: [], getConfiguration: () => ({ get: (key, fallback) => key === 'compiler' ? compiler : key === 'checkForUpdates' ? false : fallback }) }),
  });
  const original = Module.prototype.require;
  Module.prototype.require = function (name) { return name === 'vscode' ? stand : original.apply(this, arguments); };
  delete require.cache[require.resolve('../extension')];
  const extension = require('../extension');
  Module.prototype.require = original;
  extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '0' } } });
  const hints = await providers[0].provideInlayHints(document, { start: { line: 0 }, end: { line: lines.length } });
  const at = (text, nth = 0) => hints.filter(h => lines[h.position.line].trim() === text)[nth].label;
  assert.equal(at('the result is at most 100'), 'proved');
  assert.equal(at('the result is more than LEVEL'), 'checked while running');
});
