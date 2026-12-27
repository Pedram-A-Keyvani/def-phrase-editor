// The commands, with a stand-in for VS Code: node --test tests/commands.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
// packages are looked for here: none is installed
process.env.DEF_PHRASE_PKG = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-pkg-'));

// Anything of VS Code the extension touches and this test does not look at: a function that gives
// itself, so any chain of calls, properties and `new` works.
const anything = () => {
  const thing = new Proxy(function () {}, {
    get: (target, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing,
    apply: () => thing,
    construct: () => thing,
  });
  return thing;
};
// the terminal's shell is bash, on every system
const seen = { commands: {}, terminals: [], errors: [], asked: [], answer: undefined, setting: '' };
const window = new Proxy({
  terminals: seen.terminals,
  createTerminal: options => {
    const made = { ...options, sent: [], shown: false, disposed: false };
    made.sendText = text => made.sent.push(text);
    made.show = () => { made.shown = true; };
    made.dispose = () => { made.disposed = true; };
    seen.terminals.push(made);
    return made;
  },
  showErrorMessage: async message => { seen.errors.push(message); },
  showInformationMessage: async (message, ...choices) => { seen.asked.push(message); return seen.answer; },
  activeTextEditor: undefined,
}, { get: (target, key) => key in target ? target[key] : anything() });
const vscode = new Proxy({
  window,
  env: { shell: '/bin/bash' },
  commands: { registerCommand: (name, run) => { seen.commands[name] = run; return anything(); }, executeCommand: anything() },
  workspace: new Proxy({
    textDocuments: [],
    workspaceFolders: [],
    getConfiguration: () => ({ get: key => key === 'compiler' ? seen.setting : undefined, update: async () => {} }),
  }, { get: (target, key) => key in target ? target[key] : anything() }),
}, { get: (target, key) => key in target ? target[key] : anything() });
const original = Module.prototype.require;
Module.prototype.require = function (name) { return name === 'vscode' ? vscode : original.apply(this, arguments); };
const extension = require('../extension');
Module.prototype.require = original;
extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '0' } } });

// an app with a start file, and a compiler that is only a file
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-run-'));
const app = path.join(home, 'game');
fs.mkdirSync(path.join(app, 'parts'), { recursive: true });
fs.writeFileSync(path.join(app, 'package.txt'), 'start game.def\n');
fs.writeFileSync(path.join(app, 'game.def'), 'say 1\n');
fs.writeFileSync(path.join(app, 'parts', 'cards.def'), 'def a card\n    1\n');
const { COMPILER, typedLine } = require('../lib');
const compiler = path.join(home, COMPILER);
const typed = (...args) => typedLine('/bin/bash', [compiler, ...args]);
fs.writeFileSync(compiler, '');
const uri = file => ({ fsPath: file });

test('Run this program runs the app of the file in a terminal in its folder', async () => {
  seen.setting = compiler;
  await seen.commands['def-phrase.run'](uri(path.join(app, 'parts', 'cards.def')));
  const made = seen.terminals.at(-1);
  assert.deepEqual(seen.errors, []);
  assert.equal(made.cwd, app);
  assert.equal(made.shown, true);
  assert.deepEqual(made.sent, [typed('run', app)]);
});

test('running again replaces the old terminal: a program waiting for input does not take the command', async () => {
  const before = seen.terminals.at(-1);
  await seen.commands['def-phrase.run'](uri(path.join(app, 'game.def')));
  assert.equal(before.disposed, true);
  assert.equal(seen.terminals.at(-1).disposed, false);
});

test('a file of no app runs by itself', async () => {
  const alone = path.join(home, 'alone.def');
  fs.writeFileSync(alone, 'say 2\n');
  await seen.commands['def-phrase.run'](uri(alone));
  assert.deepEqual(seen.terminals.at(-1).sent, [typed('run', alone)]);
});

test('with no compiler, it says so instead of running', async () => {
  seen.setting = path.join(home, 'missing');
  const count = seen.terminals.length;
  await seen.commands['def-phrase.run'](uri(path.join(app, 'game.def')));
  assert.equal(seen.terminals.length, count);
  assert.match(seen.errors.at(-1), /compiler was not found/);
});

test('every command of package.json is registered', () => {
  const declared = require('../package.json').contributes.commands.map(c => c.command);
  for (const name of declared) assert.ok(seen.commands[name], `${name} is not registered`);
});

test('an app whose packages are not installed: Install and run installs them first', async () => {
  seen.setting = compiler;
  fs.writeFileSync(path.join(app, 'package.txt'), 'start game.def\ngames from github.com/someone/games\n    cards v1.2.0\n');
  seen.answer = 'Install and run';
  await seen.commands['def-phrase.run'](uri(path.join(app, 'game.def')));
  assert.match(seen.asked.at(-1), /github.com\/someone\/games\/cards v1.2.0/);
  assert.deepEqual(seen.terminals.at(-1).sent, [typed('install', app), typed('run', app)]);
});

test('Not now runs nothing; once installed, it runs with no question', async () => {
  const count = seen.terminals.length, asked = seen.asked.length;
  seen.answer = 'Not now';
  await seen.commands['def-phrase.run'](uri(path.join(app, 'game.def')));
  assert.equal(seen.terminals.length, count);
  fs.mkdirSync(path.join(process.env.DEF_PHRASE_PKG, 'github.com', 'someone', 'games', 'cards@v1.2.0'), { recursive: true });
  await seen.commands['def-phrase.run'](uri(path.join(app, 'game.def')));
  assert.equal(seen.asked.length, asked + 1);
  assert.deepEqual(seen.terminals.at(-1).sent, [typed('run', app)]);
});

test('a package replaced by a folder needs no install', async () => {
  fs.writeFileSync(path.join(app, 'package.txt'), 'start game.def\ndice from github.com/someone/dice v1.0.0\nreplace github.com/someone/dice => ../dice\n');
  assert.deepEqual(require('../lib').missingPackages(app), []);
});

test('a command is typed the way the shell of the terminal reads it', () => {
  const words = ['C:\\my apps\\def-phrase.exe', 'run', "C:\\Ann's\\game"];
  assert.equal(typedLine('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', words), "& 'C:\\my apps\\def-phrase.exe' 'run' 'C:\\Ann''s\\game'");
  assert.equal(typedLine('C:\\Program Files\\PowerShell\\7\\pwsh.exe', words).slice(0, 3), "& '");
  assert.equal(typedLine('C:\\WINDOWS\\System32\\cmd.exe', words), '"C:\\my apps\\def-phrase.exe" "run" "C:\\Ann\'s\\game"');
  assert.equal(typedLine('/bin/zsh', ['/a b/def-phrase', 'run', '/it is $5']), '"/a b/def-phrase" "run" "/it is \\$5"');
});
