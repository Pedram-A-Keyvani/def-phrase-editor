// A file that needs several resources: one quick fix adds them all. node --test tests/uses.test.js
// The compiler is a stand-in that says what `def-phrase problems` says of such a file.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const lib = require('../lib.js');
const Module = require('node:module');

test('the compiler names three resources: one quick fix adds the three, after the file\'s own', { skip: process.platform === 'win32' && 'its stand-in for the compiler is a shell script' }, async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-uses-'));
  const file = path.join(folder, 'a.def');
  const text = 'books is []\nadd "Dune" to books\n\nresources\n    lib/console\n    lib/forms\n';
  fs.writeFileSync(file, text);
  const compiler = path.join(folder, 'def-phrase');
  fs.writeFileSync(compiler, '#!/bin/sh\nprintf \'a.def\\t2\\tcannot read this line without the resource `lib/lists`; the file also needs the resource `lib/comparison` and the resource `lib/text`\\tlib/lists|lib/comparison|lib/text\\n\'\nexit 1\n');
  fs.chmodSync(compiler, 0o755);

  const document = { uri: { fsPath: file, toString: () => file, scheme: 'file' }, languageId: 'def-phrase', isDirty: false, getText: () => text, lineAt: n => ({ text: text.split('\n')[n] }), lineCount: 7 };
  class Range { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }
  class Position { constructor(line, character) { this.line = line; this.character = character; } }
  class Diagnostic { constructor(range, message) { this.range = range; this.message = message; } }
  class CodeAction { constructor(title) { this.title = title; } }
  class WorkspaceEdit { constructor() { this.inserted = []; } insert(uri, at, added) { this.inserted.push({ line: at.line, added }); } }
  const anything = () => {
    const thing = new Proxy(function () {}, { get: (t, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing, apply: () => thing, construct: () => thing });
    return thing;
  };
  const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });
  const shown = new Map(), actionProviders = [];
  let opened;
  const stand = deep({
    Range, Position, Diagnostic, CodeAction, WorkspaceEdit, CodeActionKind: { QuickFix: 'quickfix' }, DiagnosticSeverity: { Error: 0 },
    languages: deep({
      createDiagnosticCollection: () => ({ set: (uri, list) => shown.set(uri.toString(), list), delete: uri => shown.delete(uri.toString()), dispose: () => {} }),
      registerCodeActionsProvider: (selector, provider) => { actionProviders.push(provider); return anything(); },
    }),
    workspace: deep({
      isTrusted: true, textDocuments: [document], workspaceFolders: [],
      getConfiguration: () => ({ get: (key, fallback) => key === 'compiler' ? compiler : fallback }),
      onDidOpenTextDocument: run => { opened = run; return anything(); },
    }),
    window: deep({ createOutputChannel: () => ({ appendLine: () => {} }), visibleTextEditors: [] }),
  });
  const original = Module.prototype.require;
  Module.prototype.require = function (name) { return name === 'vscode' ? stand : original.apply(this, arguments); };
  delete require.cache[require.resolve('../extension')];
  const extension = require('../extension');
  Module.prototype.require = original;
  extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '0' } } });

  opened(document);
  await new Promise(done => setTimeout(done, 500));
  const [error] = shown.get(file);
  const actions = actionProviders.flatMap(p => p.provideCodeActions(document, error.range, { diagnostics: [error] }) || []);
  const all = actions[0];
  assert.equal(all.title, 'Add the 3 resources: lib/lists, lib/comparison, lib/text');
  assert.equal(all.isPreferred, true);
  assert.deepEqual(all.edit.inserted, [{ line: 6, added: '    lib/lists\n    lib/comparison\n    lib/text\n' }]);
  assert.deepEqual(actions.slice(1, 4).map(a => [a.title, a.isPreferred]), [
    ['Add the resource `lib/lists`', false], ['Add the resource `lib/comparison`', false], ['Add the resource `lib/text`', false],
  ]);
});

test('a comment among the resources is not part of the file', () => {
  const i = lib.indexText('/nowhere/a.def', 'say 1 + 2\n\nresources\n    lib/math\n    lib/console\n\n    lib/lists: later\n    ---\n    total from counter\n');
  assert.deepStrictEqual(i.sequence, [['import', 'lib/math'], ['import', 'lib/console'], ['import', 'counter']]);
});
