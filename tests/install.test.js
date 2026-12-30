// A package the app needs is not installed: the quick fix installs it and checks again.
// node --test tests/install.test.js. The compiler is a stand-in that writes down what it is asked.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

test('Install the packages runs `def-phrase install` for the app, then asks the compiler again', { skip: process.platform === 'win32' && 'its stand-in for the compiler is a shell script' }, async () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-install-'));
  fs.writeFileSync(path.join(app, 'package.txt'), 'start a.def\nlib from github.com/someone/lib v1.0.0\n');
  const file = path.join(app, 'a.def');
  fs.writeFileSync(file, '// A list.\n\nresources\n    lib/console\n');
  const asked = path.join(app, 'asked.txt');
  const compiler = path.join(app, 'def-phrase');
  // `problems` says the package is missing until `install` has run
  fs.writeFileSync(compiler, `#!/bin/sh\necho "$*" >> "${asked}"\n`
    + `if [ "$1" = install ]; then touch "${app}/installed"; exit 0; fi\n`
    + `if [ "$1" = problems ] && [ ! -f "${app}/installed" ]; then printf '\\t0\\tgithub.com/someone/lib v1.0.0 is not installed: run \`def-phrase install ${app}\` to fetch it\\t\\n'; exit 1; fi\n`);
  fs.chmodSync(compiler, 0o755);

  const document = { uri: { fsPath: file, toString: () => file, scheme: 'file' }, languageId: 'def-phrase', isDirty: false, getText: () => '// A list.\n\nresources\n    lib/console\n', lineAt: () => ({ text: '// A list.' }), lineCount: 2 };
  class Range { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }
  class Diagnostic { constructor(range, message) { this.range = range; this.message = message; } }
  class CodeAction { constructor(title) { this.title = title; } }
  const anything = () => {
    const thing = new Proxy(function () {}, { get: (t, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing, apply: () => thing, construct: () => thing });
    return thing;
  };
  const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });
  const shown = new Map(), commands = {}, actionProviders = [];
  let opened;
  const stand = deep({
    Range, Diagnostic, CodeAction, CodeActionKind: { QuickFix: 'quickfix' }, DiagnosticSeverity: { Error: 0 }, ProgressLocation: { Notification: 15 },
    languages: deep({
      createDiagnosticCollection: () => ({ set: (uri, list) => shown.set(uri.toString(), list), delete: uri => shown.delete(uri.toString()), dispose: () => {} }),
      registerCodeActionsProvider: (selector, provider) => { actionProviders.push(provider); return anything(); },
    }),
    commands: deep({ registerCommand: (name, run) => { commands[name] = run; return anything(); } }),
    workspace: deep({
      isTrusted: true, textDocuments: [document], workspaceFolders: [],
      getConfiguration: () => ({ get: (key, fallback) => key === 'compiler' ? compiler : fallback }),
      onDidOpenTextDocument: run => { opened = run; return anything(); },
    }),
    window: deep({
      createOutputChannel: () => ({ appendLine: () => {} }), visibleTextEditors: [],
      withProgress: async (options, run) => run({ report: () => {} }),
      showErrorMessage: async message => { throw new Error(message); },
    }),
  });
  const original = Module.prototype.require;
  Module.prototype.require = function (name) { return name === 'vscode' ? stand : original.apply(this, arguments); };
  delete require.cache[require.resolve('../extension')];
  const extension = require('../extension');
  Module.prototype.require = original;
  extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '0' } } });

  const until = async so => { for (let i = 0; i < 400 && !so(); i++) await new Promise(done => setTimeout(done, 25)); };
  // the file is checked a moment after it opens
  opened(document);
  await until(() => shown.has(file));
  const [error] = shown.get(file);
  assert.match(error.message, /v1\.0\.0 is not installed/);
  const actions = actionProviders.flatMap(p => p.provideCodeActions(document, error.range, { diagnostics: [error] }) || []);
  const install = actions.find(a => a.title === 'Install the packages');
  assert.ok(install, 'the quick fix is offered');
  assert.ok(!actions.some(a => /another way/.test(a.title)), 'a missing package is not a line to write again');

  await commands[install.command.command](...install.command.arguments);
  await until(() => !shown.has(file));
  assert.match(fs.readFileSync(asked, 'utf8'), new RegExp(`install ${app}\\n`));
  assert.equal(shown.has(file), false, 'checked again: the error is gone');
});
