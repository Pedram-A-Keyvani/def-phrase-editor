// Installing the compiler from VS Code, with a stand-in for it: node --test tests/setup.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

// a computer with no def-phrase
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-home-'));
process.env.HOME = process.env.USERPROFILE = home;
process.env.LOCALAPPDATA = path.join(home, 'local');
process.env.PATH = path.join(home, 'nothing');

const anything = () => {
  const thing = new Proxy(function () {}, {
    get: (target, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing,
    apply: () => thing, construct: () => thing,
  });
  return thing;
};
const seen = { commands: {}, terminals: [], said: [], answers: [], asked: [], typed: [], kept: {}, opened: [], ran: [], setting: '' };
const say = async (message, ...rest) => { seen.said.push({ message, rest }); return seen.answers.shift(); };
const over = own => new Proxy(own, { get: (target, key) => key in target ? target[key] : anything() });
const vscode = over({
  window: over({
    terminals: [],
    createTerminal: options => {
      const made = { ...options, sent: [], show() {}, dispose() {}, sendText(text) { made.sent.push(text); } };
      seen.terminals.push(made);
      return made;
    },
    showErrorMessage: say, showInformationMessage: say, showWarningMessage: say, activeTextEditor: undefined,
    showOpenDialog: async () => [{ fsPath: home }],
    showInputBox: async options => { seen.asked.push(options); return seen.typed.shift(); },
  }),
  Uri: over({ parse: text => text, file: file => ({ fsPath: file }) }),
  env: { shell: '/bin/bash', openExternal: address => seen.opened.push(address) },
  commands: { registerCommand: (name, run) => { seen.commands[name] = run; return anything(); }, executeCommand: async name => { seen.ran.push(name); } },
  workspace: over({ textDocuments: [], workspaceFolders: [], getConfiguration: () => ({ get: key => key === 'compiler' ? seen.setting : undefined, update: async () => {} }) }),
});
const original = Module.prototype.require;
Module.prototype.require = function (name) { return name === 'vscode' ? vscode : original.apply(this, arguments); };
const extension = require('../extension');
Module.prototype.require = original;
extension.activate({ subscriptions: [], globalState: { get: (key, other) => seen.kept[key] ?? other, update: async (key, value) => { seen.kept[key] = value; } }, extension: { packageJSON: { version: '0' } } });
const lib = require('../lib');
const install = () => seen.commands['def-phrase.installCompiler']();
const windows = process.platform === 'win32';

test('the line is shown before anything runs, and only "Run it in a terminal" runs it', async () => {
  for (const answer of [undefined, 'How to install it myself']) {
    seen.answers = [answer];
    await install();
    const { message, rest: [options] } = seen.said.at(-1);
    assert.equal(message, 'Install def-phrase?');
    assert.equal(options.modal, true);
    assert.ok(options.detail.includes(lib.INSTALL.line) && options.detail.includes(lib.INSTALL.folder));
    assert.deepEqual(seen.terminals, []);
  }
  assert.deepEqual(seen.opened, ['https://github.com/Pedram-A-Keyvani/def-phrase#install']);
});

test('the line is the one of the README of the compiler', { skip: !fs.existsSync(path.join(__dirname, '../../def-phrase/README.md')) }, () => {
  assert.ok(fs.readFileSync(path.join(__dirname, '../../def-phrase/README.md'), 'utf8').includes(`\n${lib.INSTALL.line}\n`));
});

test('a program with no compiler to run it: the error offers to install it', async () => {
  const file = path.join(home, 'a.def');
  fs.writeFileSync(file, 'say 1\n');
  seen.answers = ['Install def-phrase…', undefined];
  await seen.commands['def-phrase.run']({ fsPath: file });
  assert.match(seen.said.at(-2).message, /compiler was not found/);
  assert.equal(seen.said.at(-1).message, 'Install def-phrase?');
  assert.deepEqual(seen.terminals, []);
});

// what the line does, by hand: the file comes some time after it was typed
const arrives = text => setTimeout(() => {
  fs.mkdirSync(path.dirname(lib.installedCompiler()), { recursive: true });
  fs.writeFileSync(lib.installedCompiler(), `#!/bin/sh\necho ${text}\n`, { mode: 0o755 });
}, 300);

test('it runs in a terminal, and is used as soon as it is there, with no other start of VS Code', { skip: windows }, async () => {
  assert.equal(lib.compilerFor(path.join(home, 'a.def'), ''), null);
  seen.answers = ['Run it in a terminal', 'New app…'];
  arrives('def-phrase v9.0.0');
  await install();
  assert.deepEqual(seen.terminals.at(-1).sent, [lib.INSTALL.line]);
  assert.equal(seen.terminals.at(-1).cwd, home);
  assert.equal(seen.said.at(-1).message, 'def-phrase v9.0.0 is installed, and the extension uses it.');
  assert.deepEqual(seen.ran, ['def-phrase.newApp']);
  assert.equal(lib.compilerFor(path.join(home, 'a.def'), ''), lib.installedCompiler());
});

test('a new app says which library it is written with, and the last one is offered again', { skip: windows }, async () => {
  const library = 'example.test/words';
  for (const offered of ['', library]) {
    seen.typed = ['my-app', library];
    await seen.commands['def-phrase.newApp']();
    assert.equal(seen.asked.at(-1).value, offered);
    assert.match(seen.terminals.at(-1).sent.join(' '), /new.*my-app.*from.*example\.test\/words/);
  }
  assert.ok(seen.asked.at(-1).validateInput('words') && !seen.asked.at(-1).validateInput(library));
  const count = seen.terminals.length;
  seen.typed = ['my-app', undefined];
  await seen.commands['def-phrase.newApp']();
  assert.equal(seen.terminals.length, count, 'with no library, nothing is made');
});

test('a newer one over it is told apart; another one the setting names is said', { skip: windows }, async () => {
  seen.setting = path.join(home, 'mine');
  fs.writeFileSync(seen.setting, '');
  seen.answers = ['Run it in a terminal'];
  arrives('def-phrase v9.1.0');
  await install();
  assert.equal(seen.said.at(-1).message, `def-phrase v9.1.0 is installed, but the extension uses another one: ${seen.setting}.`);
  seen.setting = '';
});

test('a terminal that was closed is not waited for', async () => {
  const count = seen.said.length;
  seen.answers = ['Run it in a terminal'];
  setTimeout(() => { seen.terminals.at(-1).exitStatus = { code: 1 }; }, 200);
  await install();
  assert.equal(seen.said.length, count + 1);
});
