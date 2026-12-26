// Writing a line from words: node --test tests/write.test.js
// The parts are tried alone; the command is tried with the compiler and library beside this folder
// (def-phrase and def-phrase-lib, as when working on them) and a stand-in for Copilot's model.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const lib = require('../lib');
const { WorkspaceEdit } = require('./edits');

test('the lines `def-phrase find` writes, with the resources each needs', () => {
  const output = 'write:\n'
    + '    it > 10?                                 resource lib/comparison\n'
    + '        say "too big"                        \n'
    + '    price rounded to 2 places                resources lib/math, lib/text\n'
    + '\nphrases:\nsum of NUMBERS                           lists.def:36  resource lib/lists\n';
  assert.deepEqual(lib.parseFind(output), [
    { text: 'it > 10?', uses: ['lib/comparison'] },
    { text: '    say "too big"', uses: [] },
    { text: 'price rounded to 2 places', uses: ['lib/math', 'lib/text'] },
  ]);
  assert.deepEqual(lib.parseFind('sum of NUMBERS   lists.def:36\n'), []);
});

test("a model's answer: the lines of its block, else all of it", () => {
  assert.deepEqual(lib.linesFromReply('Here:\n```def\nsay sum of xs  \n\nresources\n    lib/lists\n```\nDone.'), ['say sum of xs', '', 'resources', '    lib/lists']);
  assert.deepEqual(lib.linesFromReply('\nsay 1\n'), ['say 1']);
});

test('the lines take the place of the old ones, under their indent, and their resources go with the others', () => {
  const made = lib.withLines('xs is [1]\nsay xs\n\nresources\n    lib/console\n', 1, 2, ['say sum of xs', 'say 2', '', 'resources', '    lib/lists'], '    ', ['lib/forms']);
  assert.equal(made.text, 'xs is [1]\n    say sum of xs\n    say 2\n\nresources\n    lib/console\n    lib/forms\n    lib/lists\n');
  assert.equal(made.first, 1);
  assert.equal(made.count, 2);
  assert.equal(lib.withLines('say 1\n\nresources\n    lib/lists\n', 0, 0, ['say 2', '', 'resources', '    lib/lists']).text, 'say 2\nsay 1\n\nresources\n    lib/lists\n');
});

test('the model is told the phrases, the file with the place marked, the finder\'s lines and its earlier tries', () => {
  const prompt = lib.writePrompt({
    request: 'say the sum', file: 'a.def', text: '\nsay 1\n\nresources\n    lib/console\n', line: 0, index: '- `sum of NUMBERS`',
    found: [{ text: 'say sum of xs', uses: ['lib/lists'] }], tried: [{ lines: ['say summ of xs'], error: 'no word fits it' }],
  });
  assert.match(prompt, /- `sum of NUMBERS`/);
  assert.match(prompt, /```def\n<<< HERE >>>\nsay 1\n\nresources\n    lib\/console/);
  assert.match(prompt, /`say sum of xs` needs the resource `lib\/lists`/);
  assert.match(prompt, /say summ of xs\n```\nThe compiler said: no word fits it/);
  assert.match(prompt, /# Write\nsay the sum$/);
});

test('the model is told the line as it is written and what the compiler said of it', () => {
  const prompt = lib.writePrompt({
    request: 'bmi is good if weight / height is bigger than 25', file: 'a.def', text: 'resources\n    lib/console\n', line: 1, index: '- `A is bigger than B`',
    found: [], before: { lines: ['bmi is "good" if weight / height is bigger than 25 otherwise is "bad"'], error: 'if is not set before this line' },
  });
  assert.match(prompt, /which do not read\n```def\nbmi is "good" if weight \/ height is bigger than 25 otherwise is "bad"\n```\nThe compiler said: if is not set before this line/);
  assert.match(prompt, /every library, not only the ones the file uses/);
  assert.doesNotMatch(lib.writePrompt({ request: 'x', file: 'a.def', text: '', line: 0, index: '', found: [] }), /which do not read/);
});

// ---- the command
const compiler = path.join(__dirname, '..', '..', 'def-phrase', require('../lib').COMPILER);
const library = path.join(__dirname, '..', '..', 'def-phrase-lib');
const ready = fs.existsSync(compiler) && fs.existsSync(library);

test('Write a line from words offers the lines that read, the model\'s first, and writes the one picked', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-write-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `start a.def\nneeds github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = path.join(app, 'a.def');
  fs.writeFileSync(file, 'numbers is [1, 2, 3]\nsay the sum of the numbers\n\nresources\n    lib/languages/def\n    lib/console\n    lib/forms\n');
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const document = {
    uri: { fsPath: file, toString: () => file }, languageId: 'def-phrase', isDirty: false, lineCount: lines.length,
    getText: range => range ? lines.slice(range.start.line, range.end.line + 1).join('\n') : lines.join('\n'),
    lineAt: n => ({ text: lines[n] }),
  };
  const asked = [], guides = [], offered = [], edits = [];
  const answers = ['```def\nsay summ of numbers\n```', '```def\nsay sum of numbers\n\nresources\n    lib/lists\n```'];
  const model = {
    name: 'Stand-in',
    sendRequest: async messages => {
      guides.push(messages[0]), asked.push(messages.at(-1));
      const reply = answers.shift();
      return { text: (async function* () { yield reply; })() };
    },
  };
  class Range { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }
  const vscode = {
    Range, ProgressLocation: { Notification: 15 },
    LanguageModelChatMessage: { User: text => text },
    lm: { selectChatModels: async () => [model] },
    window: {
      activeTextEditor: { document, selection: { start: { line: 1 }, end: { line: 1, character: 0 }, isEmpty: true } },
      showInputBox: async options => options.value,
      withProgress: async (options, run) => run({ report: () => {} }, { isCancellationRequested: false }),
      showQuickPick: async items => { offered.push(...items); return items[0]; },
      showInformationMessage: async message => { throw new Error(message); },
      showErrorMessage: async message => { throw new Error(message); },
      createOutputChannel: () => ({ appendLine: () => {} }),
    },
    workspace: {
      isTrusted: true,
      getConfiguration: () => ({ get: key => key === 'compiler' ? compiler : undefined }),
      applyEdit: async edit => { edits.push(edit); return true; },
    },
    WorkspaceEdit,
  };
  // the extension, with the parts of VS Code this command does not touch as nothing
  const anything = () => {
    const thing = new Proxy(function () {}, { get: (t, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing, apply: () => thing, construct: () => thing });
    return thing;
  };
  const commands = {};
  const stand = new Proxy({ ...vscode, commands: { registerCommand: (name, run) => { commands[name] = run; return anything(); }, executeCommand: anything() } },
    { get: (target, key) => key in target ? target[key] : anything() });
  const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });
  stand.window = deep(vscode.window), stand.workspace = deep(vscode.workspace);
  const original = Module.prototype.require;
  Module.prototype.require = function (name) { return name === 'vscode' ? stand : original.apply(this, arguments); };
  delete require.cache[require.resolve('../extension')];
  const extension = require('../extension');
  Module.prototype.require = original;
  extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '0' } } });

  await commands['def-phrase.writeLine']();
  assert.equal(asked.length, 2, 'the line that did not read is sent back');
  assert.match(asked[1], /The compiler said: /);
  assert.match(guides[0], /`sum of NUMBERS`/, 'the model is told the phrases, on the page before the request');
  assert.equal(guides[1], guides[0], 'the same page, read once');
  assert.equal(offered[0].description, 'Stand-in · adds lib/lists');
  assert.equal(offered[0].detail, 'reads');
  assert.equal(offered[1].description, 'phrase finder · adds lib/lists');
  assert.equal(offered[1].detail, 'reads');
  assert.equal(edits[0].applied(document.getText()), 'numbers is [1, 2, 3]\nsay sum of numbers\n\nresources\n    lib/languages/def\n    lib/console\n    lib/forms\n    lib/lists\n');
  assert.deepEqual(fs.readdirSync(app).sort(), ['a.def', 'package.txt'], 'the tried files are gone');
});

test('Write a line from words offers a picked installed phrase when the finder has no line', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-write-meaning-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `start a.def\nneeds github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = path.join(app, 'a.def');
  fs.writeFileSync(file, 'beta is 1\nbeta is an empty widget\n\nresources\n    lib/languages/def\n    lib/console\n    lib/forms\n');
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const document = {
    uri: { fsPath: file, toString: () => file, scheme: 'file' }, languageId: 'def-phrase', isDirty: false, lineCount: lines.length,
    getText: range => range ? lines.slice(range.start.line, range.end.line + 1).join('\n') : lines.join('\n'),
    lineAt: n => ({ text: lines[n] }),
  };
  const asked = [], offered = [], edits = [];
  const model = {
    name: 'Stand-in',
    sendRequest: async messages => {
      asked.push(messages.at(-1));
      return { text: (async function* () { yield '```text\nan empty table\n```'; })() };
    },
  };
  class Range { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }
  const vscode = {
    Range, ProgressLocation: { Notification: 15 },
    LanguageModelChatMessage: { User: text => text },
    lm: { selectChatModels: async () => [model] },
    window: {
      activeTextEditor: { document, selection: { start: { line: 1 }, end: { line: 1, character: 0 }, isEmpty: true } },
      showInputBox: async options => options.value,
      withProgress: async (options, run) => run({ report: () => {} }, { isCancellationRequested: false }),
      showQuickPick: async items => { offered.push(...items); return items[0]; },
      showInformationMessage: async message => { throw new Error(message); },
      showErrorMessage: async message => { throw new Error(message); },
      createOutputChannel: () => ({ appendLine: () => {} }),
    },
    workspace: {
      isTrusted: true,
      getConfiguration: () => ({ get: key => key === 'compiler' ? compiler : undefined }),
      applyEdit: async edit => { edits.push(edit); return true; },
    },
    WorkspaceEdit,
  };
  const anything = () => {
    const thing = new Proxy(function () {}, { get: (t, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing, apply: () => thing, construct: () => thing });
    return thing;
  };
  const commands = {};
  const stand = new Proxy({ ...vscode, commands: { registerCommand: (name, run) => { commands[name] = run; return anything(); }, executeCommand: anything() } },
    { get: (target, key) => key in target ? target[key] : anything() });
  const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });
  stand.window = deep(vscode.window), stand.workspace = deep(vscode.workspace);
  const original = Module.prototype.require;
  Module.prototype.require = function (name) { return name === 'vscode' ? stand : original.apply(this, arguments); };
  delete require.cache[require.resolve('../extension')];
  const extension = require('../extension');
  Module.prototype.require = original;
  extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '0' } } });

  await commands['def-phrase.writeLine']();
  assert.equal(asked.length, 1);
  assert.match(asked[0], /# Line\nbeta is an empty widget/);
  assert.match(asked[0], /- an empty table — resource lib\/tables/);
  assert.equal(offered.length, 1);
  assert.match(offered[0].label, /beta is an empty table/);
  assert.equal(offered[0].description, 'phrase meaning · adds lib/tables');
  assert.equal(offered[0].detail, 'reads');
  assert.equal(edits[0].applied(document.getText()), 'beta is 1\nbeta is an empty table\n\nresources\n    lib/languages/def\n    lib/console\n    lib/forms\n    lib/tables\n');
});

test('Write a line from words replaces a finder line that does not read with a picked phrase that does', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-write-meaning-delta-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `start a.def\nneeds github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = path.join(app, 'a.def');
  fs.writeFileSync(file, 'delta is a widget\n\nresources\n    lib/languages/def\n    lib/console\n');
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const document = {
    uri: { fsPath: file, toString: () => file, scheme: 'file' }, languageId: 'def-phrase', isDirty: false, lineCount: lines.length,
    getText: range => range ? lines.slice(range.start.line, range.end.line + 1).join('\n') : lines.join('\n'),
    lineAt: n => ({ text: lines[n] }),
  };
  const asked = [], offered = [], edits = [];
  const model = {
    name: 'Stand-in',
    sendRequest: async messages => {
      asked.push(messages.at(-1));
      return { text: (async function* () { yield '```text\nan empty table\n```'; })() };
    },
  };
  class Range { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }
  const raw = {
    Range, ProgressLocation: { Notification: 15 },
    LanguageModelChatMessage: { User: text => text },
    lm: { selectChatModels: async () => [model] },
    window: {
      activeTextEditor: { document, selection: { start: { line: 0 }, end: { line: 0, character: 0 }, isEmpty: true } },
      showInputBox: async options => options.value,
      withProgress: async (options, run) => run({ report: () => {} }, { isCancellationRequested: false }),
      showQuickPick: async items => { offered.push(...items); return items[0]; },
      showInformationMessage: async message => { throw new Error(message); },
      showErrorMessage: async message => { throw new Error(message); },
      createOutputChannel: () => ({ appendLine: () => {} }),
    },
    workspace: {
      isTrusted: true,
      getConfiguration: () => ({ get: key => key === 'compiler' ? compiler : undefined }),
      applyEdit: async edit => { edits.push(edit); return true; },
    },
    WorkspaceEdit,
  };
  const anything = () => {
    const thing = new Proxy(function () {}, { get: (t, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing, apply: () => thing, construct: () => thing });
    return thing;
  };
  const commands = {};
  const stand = new Proxy({ ...raw, commands: { registerCommand: (name, run) => { commands[name] = run; return anything(); }, executeCommand: anything() } },
    { get: (target, key) => key in target ? target[key] : anything() });
  const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });
  stand.window = deep(raw.window), stand.workspace = deep(raw.workspace);
  const original = Module.prototype.require;
  Module.prototype.require = function (name) { return name === 'vscode' ? stand : original.apply(this, arguments); };
  delete require.cache[require.resolve('../extension')];
  const extension = require('../extension');
  Module.prototype.require = original;
  extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '0' } } });

  await commands['def-phrase.writeLine']();
  assert.equal(asked.length, 1);
  assert.match(asked[0], /# Line\ndelta is a widget/);
  assert.equal(offered.length, 1, 'the finder line that does not read is not offered');
  assert.match(offered[0].label, /delta is an empty table/);
  assert.equal(offered[0].description, 'phrase meaning · adds lib/tables, lib/forms');
  assert.equal(offered[0].detail, 'reads');
  assert.equal(edits[0].applied(document.getText()), 'delta is an empty table\n\nresources\n    lib/languages/def\n    lib/console\n    lib/tables\n    lib/forms\n');
});

test('while typing: the steps together first, then each; a question keeps its lines; the line as typed is left out', () => {
  const found = [
    { text: 'add 3 to list', uses: ['lib/lists'] },
    { text: 'it > 10?', uses: ['lib/comparison'] },
    { text: '    say "big"', uses: [] },
  ];
  assert.deepEqual(lib.lineCompletions(found, 'add 3 to the list, if it is more than 10 say big'), [
    { label: 'add 3 to list  ⏎  it > 10?  ⏎  say "big"', lines: ['add 3 to list', 'it > 10?', '    say "big"'], uses: ['lib/lists', 'lib/comparison'] },
    { label: 'add 3 to list', lines: ['add 3 to list'], uses: ['lib/lists'] },
    { label: 'it > 10?  ⏎  say "big"', lines: ['it > 10?', '    say "big"'], uses: ['lib/comparison'] },
  ]);
  assert.deepEqual(lib.lineCompletions([{ text: 'say sum of xs', uses: [] }], 'say sum of xs'), []);
});

test('while typing, the line is listed as the phrases write it, with the resources it needs', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-typing-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `start a.def\nneeds github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = path.join(app, 'a.def');
  const text = 'numbers is [1, 2, 3]\n    say the sum of the numbers\n\nresources\n    lib/languages/def\n    lib/console\n    lib/forms\n';
  fs.writeFileSync(file, text);
  const lines = text.split('\n');
  const document = {
    uri: { fsPath: file, toString: () => file, scheme: 'file' }, fileName: file, languageId: 'def-phrase', isDirty: false, version: 1, lineCount: lines.length,
    getText: () => text, lineAt: n => ({ text: lines[n] }),
  };
  class Range { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }
  class Position { constructor(line, character) { this.line = line; this.character = character; } }
  class CompletionItem { constructor(label, kind) { this.label = label; this.kind = kind; } }
  class MarkdownString { appendCodeblock(code) { this.value = code; return this; } }
  const anything = () => {
    const thing = new Proxy(function () {}, { get: (t, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing, apply: () => thing, construct: () => thing });
    return thing;
  };
  const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });
  const providers = [];
  const stand = deep({
    Range, Position, CompletionItem, MarkdownString, CompletionItemKind: { Snippet: 27 },
    TextEdit: { insert: (at, inserted) => ({ at, inserted }) },
    languages: deep({ getDiagnostics: () => [], registerCompletionItemProvider: (selector, provider, ...characters) => { providers.push({ provider, characters }); return anything(); } }),
    workspace: deep({
      isTrusted: true, textDocuments: [document], workspaceFolders: [],
      getConfiguration: () => ({ get: (key, fallback) => key === 'compiler' ? compiler : fallback }),
      findFiles: async () => [],
    }),
    window: deep({ createOutputChannel: () => ({ appendLine: () => {} }), visibleTextEditors: [] }),
  });
  const original = Module.prototype.require;
  Module.prototype.require = function (name) { return name === 'vscode' ? stand : original.apply(this, arguments); };
  delete require.cache[require.resolve('../extension')];
  const extension = require('../extension');
  Module.prototype.require = original;
  extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '0' } } });

  const typing = providers.find(p => p.characters.includes(' '));
  assert.ok(typing, 'a provider asks on a space');
  const token = { isCancellationRequested: false };
  const items = await typing.provider.provideCompletionItems(document, new Position(1, lines[1].length), token, {});
  assert.equal(items[0].label, 'say the sum of numbers');
  assert.equal(items[0].insertText, 'say the sum of numbers');
  assert.equal(items[0].filterText, 'say the sum of the numbers');
  assert.deepEqual([items[0].range.start.character, items[0].range.end.character], [4, lines[1].length]);
  assert.equal(items[0].detail, 'def-phrase: as the phrases write it · adds lib/lists');
  assert.deepEqual(items[0].additionalTextEdits, [{ at: new Position(7, 0), inserted: '    lib/lists\n' }]);
  // one word, a comment: nothing is asked
  const one = { ...document, lineAt: () => ({ text: 'say' }) };
  assert.deepEqual(await typing.provider.provideCompletionItems(one, new Position(1, 3), token, {}), []);
  const comment = { ...document, lineAt: () => ({ text: '// say the sum' }) };
  assert.deepEqual(await typing.provider.provideCompletionItems(comment, new Position(1, 14), token, {}), []);
});

test('find --json: the ranked phrases, each with its resource, comment and examples', () => {
  const output = JSON.stringify({
    query: 'open a file',
    write: [{ line: 'say sum', uses: ['lib/lists'] }],
    parts: [{
      part: 'open a file',
      phrases: [{
        phrase: 'file PATH exists', file: '/x/files.def', line: 102, use: 'lib/files',
        does: 'True if there is a file at PATH.', examples: [{ line: 'file "a.txt" exists', gives: 'True' }], kinds: ['given value'],
      }],
    }],
  });
  assert.deepEqual(lib.parseFindJson(output), {
    query: 'open a file',
    write: [{ text: 'say sum', uses: ['lib/lists'] }],
    phrases: [{
      phrase: 'file PATH exists', file: '/x/files.def', line: 102, use: 'lib/files',
      does: 'True if there is a file at PATH.', examples: [{ line: 'file "a.txt" exists', gives: 'True' }], kinds: ['given value'],
    }],
  });
  assert.equal(lib.parseFindJson('not json'), null);
});

test('Ctrl+Space on a code line lists the phrases the find index ranks for what is typed, not the whole library', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-ctrl-space-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `start a.def\nneeds github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = path.join(app, 'a.def');
  const text = 'numbers is [1, 2, 3]\nopen a file\nsay the sum of the numbers\n\nopen a file\n-----------\n\nsay "Hello"\n\nresources\n    lib/languages/def\n    lib/console\n    lib/forms\n';
  fs.writeFileSync(file, text);
  const lines = text.split('\n');
  const document = {
    uri: { fsPath: file, toString: () => file, scheme: 'file' }, fileName: file, languageId: 'def-phrase', isDirty: false, version: 1, lineCount: lines.length,
    getText: () => text, lineAt: n => ({ text: lines[n] }),
  };
  class Range { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }
  class Position { constructor(line, character) { this.line = line; this.character = character; } }
  class CompletionItem { constructor(label, kind) { this.label = label; this.kind = kind; } }
  class MarkdownString { constructor(value = '') { this.value = value; } appendCodeblock(code) { this.value = code; return this; } }
  class SnippetString { constructor(value = '') { this.value = value; } }
  const anything = () => {
    const thing = new Proxy(function () {}, { get: (t, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing, apply: () => thing, construct: () => thing });
    return thing;
  };
  const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });
  const providers = [];
  const stand = deep({
    Range, Position, CompletionItem, MarkdownString, SnippetString,
    CompletionItemKind: { Snippet: 27, Function: 1, Keyword: 13, Operator: 24, Variable: 5, File: 16 },
    CompletionTriggerKind: { Invoke: 0, TriggerCharacter: 1 },
    TextEdit: { insert: (at, inserted) => ({ at, inserted }) },
    languages: deep({ getDiagnostics: () => [], registerCompletionItemProvider: (selector, provider, ...characters) => { providers.push({ provider, characters }); return anything(); } }),
    workspace: deep({
      isTrusted: true, textDocuments: [document], workspaceFolders: [],
      getConfiguration: () => ({ get: (key, fallback) => key === 'compiler' ? compiler : fallback }),
      findFiles: async () => [],
    }),
    window: deep({ createOutputChannel: () => ({ appendLine: () => {} }), visibleTextEditors: [] }),
  });
  const original = Module.prototype.require;
  Module.prototype.require = function (name) { return name === 'vscode' ? stand : original.apply(this, arguments); };
  delete require.cache[require.resolve('../extension')];
  const extension = require('../extension');
  Module.prototype.require = original;
  extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '0' } } });

  const general = providers.find(p => p.characters.includes('.'));
  const typing = providers.find(p => p.characters.includes(' '));
  const token = { isCancellationRequested: false };
  const ctrlSpace = { triggerKind: 0 }; // CompletionTriggerKind.Invoke
  const items = await general.provider.provideCompletionItems(document, new Position(1, lines[1].length), token, ctrlSpace);
  const labels = items.map(i => i.label);
  assert.ok(labels.includes('file PATH exists'), 'the phrases that fit the typed line are offered');
  assert.ok(!labels.includes('say VALUE') && !labels.includes('sum of NUMBERS'), 'unrelated phrases are not listed');
  assert.ok(items.length < 20, 'not almost all of the library');
  const fileItem = items.find(i => i.label === 'file PATH exists');
  assert.equal(fileItem.insertText.value, 'file ${1:PATH} exists');
  assert.equal(fileItem.filterText, 'open a file');
  assert.deepEqual([fileItem.range.start.line, fileItem.range.start.character, fileItem.range.end.line, fileItem.range.end.character], [1, 0, 1, lines[1].length]);
  assert.equal(fileItem.detail, 'def-phrase: files.def · adds lib/files');
  assert.match(fileItem.documentation.value, /True if there is a file/);
  assert.match(fileItem.documentation.value, /file "no\/such\/file\.txt" exists/);
  assert.match(fileItem.documentation.value, /Needs the resource `lib\/files`/);
  assert.deepEqual(fileItem.additionalTextEdits, [{ at: new Position(13, 0), inserted: '    lib/files\n' }]);
  // the line that `find` can write is offered too, from the line suggestions provider
  const written = await typing.provider.provideCompletionItems(document, new Position(2, lines[2].length), token, ctrlSpace);
  assert.equal(written[0].label, 'say the sum of numbers');
  assert.equal(written[0].detail, 'def-phrase: as the phrases write it · adds lib/lists');
  const ranked = await general.provider.provideCompletionItems(document, new Position(2, lines[2].length), token, ctrlSpace);
  assert.deepEqual(ranked.filter(i => i.kind === stand.CompletionItemKind.Function).map(i => i.label), ['say VALUE']);
  assert.equal(ranked.find(i => i.label === 'say VALUE').insertText.value, 'say ${1:VALUE}');
  // an empty line has nothing to rank: no wall of phrases
  const empty = await general.provider.provideCompletionItems(document, new Position(3, 0), token, ctrlSpace);
  assert.ok(empty.every(i => i.kind !== stand.CompletionItemKind.Function));
  // a comment asks the finder nothing
  const comment = await general.provider.provideCompletionItems(document, new Position(4, lines[4].length), token, ctrlSpace);
  assert.deepEqual(comment, []);
});

function openMeaningEditor({ text, suggestByMeaning = true, available = true, reply = async () => 'NONE' }) {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-meaning-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `start a.def\nneeds github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = path.join(app, 'a.def');
  fs.writeFileSync(file, text);
  const lines = text.split('\n');
  const document = {
    uri: { fsPath: file, toString: () => file, scheme: 'file' }, fileName: file, languageId: 'def-phrase', isDirty: false, version: 1, lineCount: lines.length,
    getText: () => text, lineAt: n => ({ text: lines[n] }),
  };
  class Range { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }
  class Position { constructor(line, character) { this.line = line; this.character = character; } }
  class CompletionItem { constructor(label, kind) { this.label = label; this.kind = kind; } }
  class MarkdownString { constructor(value = '') { this.value = value; } appendCodeblock(code) { this.value = code; return this; } }
  class SnippetString { constructor(value = '') { this.value = value; } }
  const anything = () => {
    const thing = new Proxy(function () {}, { get: (t, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing, apply: () => thing, construct: () => thing });
    return thing;
  };
  const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });
  const providers = [], calls = [], logs = [];
  const model = {
    name: 'Stand-in',
    sendRequest: async (messages, options, token) => {
      const call = { messages, options, token, prompt: messages.at(-1) };
      calls.push(call);
      const answer = await reply(call);
      return { text: (async function* () { yield answer; })() };
    },
  };
  const stand = deep({
    Range, Position, CompletionItem, MarkdownString, SnippetString,
    CompletionItemKind: { Snippet: 27, Function: 1, Keyword: 13, Operator: 24, Variable: 5, File: 16 },
    CompletionTriggerKind: { Invoke: 0, TriggerCharacter: 1 },
    LanguageModelChatMessage: { User: text => text, Assistant: text => text },
    TextEdit: { insert: (at, inserted) => ({ at, inserted }) },
    lm: deep({ selectChatModels: async () => available ? [model] : [] }),
    languages: deep({ getDiagnostics: () => [], registerCompletionItemProvider: (selector, provider, ...characters) => { providers.push({ provider, characters }); return anything(); } }),
    workspace: deep({
      isTrusted: true, textDocuments: [document], workspaceFolders: [],
      getConfiguration: () => ({ get: (key, fallback) => key === 'compiler' ? compiler : key === 'suggestByMeaning' ? suggestByMeaning : key === 'suggestLines' ? true : fallback }),
      findFiles: async () => [],
    }),
    window: deep({ createOutputChannel: () => ({ appendLine: line => logs.push(line) }), visibleTextEditors: [] }),
    commands: deep({ registerCommand: () => anything() }),
  });
  const original = Module.prototype.require;
  Module.prototype.require = function (name) { return name === 'vscode' ? stand : original.apply(this, arguments); };
  delete require.cache[require.resolve('../extension')];
  const extension = require('../extension');
  Module.prototype.require = original;
  extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '0' } } });
  return {
    document, lines, calls, logs, Position, general: providers.find(p => p.characters.includes('.')),
    typing: providers.find(p => p.characters.includes(' ')),
  };
}

test('meaning fallback picks only installed phrases, replaces the typed part, and is cached per query', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const text = [
    'beta is {}',
    'beta is an empty widget',
    '',
    'an empty object',
    '',
    'open a file',
    '',
    'set x to 5',
    '',
    'resources',
    '    lib/languages/def',
    '    lib/console',
    '',
  ].join('\n');
  const editor = openMeaningEditor({
    text, suggestByMeaning: true,
    reply: async () => '```text\nan empty table\n```',
  });
  const line = editor.lines.indexOf('beta is an empty widget');
  const token = { isCancellationRequested: false };
  const ctrlSpace = { triggerKind: 0 };
  const position = new editor.Position(line, editor.lines[line].length);
  const items = await editor.general.provider.provideCompletionItems(editor.document, position, token, ctrlSpace);
  const item = items.find(i => i.label === 'an empty table');
  assert.ok(item, 'the phrase of the installed library is offered');
  assert.equal(item.insertText.value, 'an empty table');
  assert.equal(item.filterText, 'an empty widget');
  assert.deepEqual([item.range.start.line, item.range.start.character, item.range.end.line, item.range.end.character], [line, 8, line, editor.lines[line].length]);
  assert.equal(item.detail, 'def-phrase: tables.def · adds lib/tables, lib/forms');
  assert.match(item.documentation.value, /A table with no names in it yet/);
  assert.match(item.documentation.value, /an empty table` → `\{\}/);
  assert.match(item.documentation.value, /Needs the resource `lib\/tables`/);
  assert.match(item.documentation.value, /Needs the resource `lib\/forms`/);
  assert.equal(item.additionalTextEdits[0].at.line, editor.lines.length - 1);
  assert.equal(item.additionalTextEdits[0].inserted, '    lib/tables\n    lib/forms\n');
  const accepted = editor.lines[line].slice(0, item.range.start.character) + item.insertText.value + editor.lines[line].slice(item.range.end.character);
  assert.equal(accepted, 'beta is an empty table');
  assert.equal(editor.calls.length, 1);
  const prompt = editor.calls[0].prompt;
  assert.match(prompt, /# Line\nbeta is an empty widget/);
  assert.match(prompt, /- an empty table — resource lib\/tables — A table with no names/);
  assert.match(prompt, /Never invent a phrase/);

  const written = await editor.typing.provider.provideCompletionItems(editor.document, position, token, ctrlSpace);
  assert.equal(written[0].label, 'beta is an empty table');
  assert.match(written[0].detail, /adds lib\/tables/);
  assert.equal(editor.calls.length, 1, 'the same query is answered from the cache');
  const again = await editor.general.provider.provideCompletionItems(editor.document, position, token, ctrlSpace);
  assert.ok(again.some(i => i.label === 'an empty table'));
  assert.equal(editor.calls.length, 1, 'asking the same line again asks the model once');

  const deterministic = [
    ['an empty object', 'an empty object'],
    ['open a file', 'file PATH exists'],
  ];
  for (const [typed, label] of deterministic) {
    const at = editor.lines.indexOf(typed);
    const list = await editor.general.provider.provideCompletionItems(editor.document, new editor.Position(at, typed.length), token, ctrlSpace);
    assert.ok(list.some(i => i.label === label), `${typed} keeps its finder phrases`);
  }
  const writeLine = editor.lines.indexOf('set x to 5');
  await editor.general.provider.provideCompletionItems(editor.document, new editor.Position(writeLine, 'set x to 5'.length), token, ctrlSpace);
  assert.equal(editor.calls.length, 1, 'a good finder line does not ask the model');
});

test('a finder line that does not read (delta is widget) is no match: the meaning fallback offers the phrase that does', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const text = 'delta is a widget\n\nresources\n    lib/languages/def\n    lib/console\n';
  const editor = openMeaningEditor({ text, reply: async () => '```text\nan empty table\n```' });
  const line = editor.lines.indexOf('delta is a widget');
  const token = { isCancellationRequested: false };
  const ctrlSpace = { triggerKind: 0 };
  const position = new editor.Position(line, editor.lines[line].length);
  const items = await editor.general.provider.provideCompletionItems(editor.document, position, token, ctrlSpace);
  const item = items.find(i => i.label === 'an empty table');
  assert.ok(item, 'the model may pick an existing phrase when the finder line leaves object unset');
  assert.deepEqual([item.range.start.line, item.range.start.character, item.range.end.line, item.range.end.character], [line, 9, line, editor.lines[line].length]);
  assert.equal(item.detail, 'def-phrase: tables.def · adds lib/tables, lib/forms');
  assert.equal(item.additionalTextEdits[0].inserted, '    lib/tables\n    lib/forms\n');
  const accepted = editor.lines[line].slice(0, item.range.start.character) + item.insertText.value + editor.lines[line].slice(item.range.end.character);
  assert.equal(accepted, 'delta is an empty table');
  const written = await editor.typing.provider.provideCompletionItems(editor.document, position, token, ctrlSpace);
  assert.equal(written[0].label, 'delta is an empty table');
  assert.match(written[0].detail, /adds lib\/tables, lib\/forms/);
  assert.ok(!written.some(i => i.label === 'delta is widget'), 'the finder line that does not read is not offered over the phrase');
  assert.equal(editor.calls.length, 1);

  const alone = openMeaningEditor({ text, available: false });
  const aloneLine = alone.lines.indexOf('delta is a widget');
  const alonePosition = new alone.Position(aloneLine, alone.lines[aloneLine].length);
  const aloneItems = await alone.general.provider.provideCompletionItems(alone.document, alonePosition, token, ctrlSpace);
  const aloneWritten = await alone.typing.provider.provideCompletionItems(alone.document, alonePosition, token, ctrlSpace);
  for (const list of [aloneItems, aloneWritten]) {
    assert.ok(!list.some(i => /delta is widget/.test(i.label)), 'without a model the line that does not read is left out');
  }
});

test('meaning fallback keeps the typed prefix for another wording: an empty gadget offers an empty table', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const text = 'gamma is an empty gadget\n\nresources\n    lib/languages/def\n    lib/console\n';
  const editor = openMeaningEditor({ text, reply: async () => '```text\nan empty table\n```' });
  const line = editor.lines.indexOf('gamma is an empty gadget');
  const token = { isCancellationRequested: false };
  const ctrlSpace = { triggerKind: 0 };
  const position = new editor.Position(line, editor.lines[line].length);
  const items = await editor.general.provider.provideCompletionItems(editor.document, position, token, ctrlSpace);
  const item = items.find(i => i.label === 'an empty table');
  assert.ok(item);
  assert.deepEqual([item.range.start.character, item.range.end.character], [9, editor.lines[line].length]);
  assert.equal(item.detail, 'def-phrase: tables.def · adds lib/tables, lib/forms');
  const accepted = editor.lines[line].slice(0, 9) + item.insertText.value;
  assert.equal(accepted, 'gamma is an empty table');
});

test('model picks are checked: invented and misleading phrases never show, and missing/failing models leave find use', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const text = 'beta is {}\nbeta is an empty widget\n\nopen a file\n\nresources\n    lib/languages/def\n    lib/console\n';
  const invalid = openMeaningEditor({ text, reply: async () => '```text\nVALUE is empty\na made up phrase\n```' });
  const line = invalid.lines.indexOf('beta is an empty widget');
  const token = { isCancellationRequested: false };
  const ctrlSpace = { triggerKind: 0 };
  const position = new invalid.Position(line, invalid.lines[line].length);
  const items = await invalid.general.provider.provideCompletionItems(invalid.document, position, token, ctrlSpace);
  const written = await invalid.typing.provider.provideCompletionItems(invalid.document, position, token, ctrlSpace);
  for (const list of [items, written]) {
    assert.ok(!list.some(i => i.label === 'VALUE is empty'));
    assert.ok(!list.some(i => i.label === 'a made up phrase'));
    assert.ok(!list.some(i => /beta is empty/.test(i.label)));
  }
  assert.equal(invalid.calls.length, 1);

  const off = openMeaningEditor({ text, suggestByMeaning: false, reply: async () => '```text\nan empty table\n```' });
  const offLine = off.lines.indexOf('beta is an empty widget');
  const offItems = await off.general.provider.provideCompletionItems(off.document, new off.Position(offLine, off.lines[offLine].length), token, ctrlSpace);
  assert.ok(!offItems.some(i => i.label === 'an empty table'));
  assert.equal(off.calls.length, 0);
  const offOpen = off.lines.indexOf('open a file');
  const offFound = await off.general.provider.provideCompletionItems(off.document, new off.Position(offOpen, 'open a file'.length), token, ctrlSpace);
  assert.ok(offFound.some(i => i.label === 'file PATH exists'));

  const none = openMeaningEditor({ text, available: false });
  const noneLine = none.lines.indexOf('beta is an empty widget');
  const noneItems = await none.general.provider.provideCompletionItems(none.document, new none.Position(noneLine, none.lines[noneLine].length), token, ctrlSpace);
  assert.ok(!noneItems.some(i => i.label === 'an empty table'));
  const noneOpen = none.lines.indexOf('open a file');
  const noneFound = await none.general.provider.provideCompletionItems(none.document, new none.Position(noneOpen, 'open a file'.length), token, ctrlSpace);
  assert.ok(noneFound.some(i => i.label === 'file PATH exists'));

  const failing = openMeaningEditor({ text, reply: async () => { throw new Error('no network'); } });
  const failingLine = failing.lines.indexOf('beta is an empty widget');
  const failingItems = await failing.general.provider.provideCompletionItems(failing.document, new failing.Position(failingLine, failing.lines[failingLine].length), token, ctrlSpace);
  assert.ok(!failingItems.some(i => i.label === 'an empty table'));
  assert.equal(failing.calls.length, 1);
  assert.ok(failing.logs.some(l => /the language model \(finding phrases\): no network/.test(l)));
  const failingOpen = failing.lines.indexOf('open a file');
  const failingFound = await failing.general.provider.provideCompletionItems(failing.document, new failing.Position(failingOpen, 'open a file'.length), token, ctrlSpace);
  assert.ok(failingFound.some(i => i.label === 'file PATH exists'));
});

test('a newer query cancels the stale model request and its stale pick is ignored', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder', timeout: 20000 }, async () => {
  const text = 'beta is {}\nbeta is an empty widget\nalpha is an empty widget\n\nresources\n    lib/languages/def\n    lib/console\n';
  let firstStarted, firstToken, cancelled = false;
  const started = new Promise(resolve => { firstStarted = resolve; });
  const editor = openMeaningEditor({
    text,
    reply: async call => {
      if (!firstToken) {
        firstToken = call.token;
        firstStarted();
        return new Promise(resolve => {
          let done = false;
          const finish = () => { if (!done) { done = true; resolve('```text\nan empty list\n```'); } };
          call.token.onCancellationRequested(() => { cancelled = true; finish(); });
          setTimeout(finish, 1000);
        });
      }
      return '```text\nan empty table\n```';
    },
  });
  const beta = editor.lines.indexOf('beta is an empty widget');
  const alpha = editor.lines.indexOf('alpha is an empty widget');
  const token = { isCancellationRequested: false };
  const ctrlSpace = { triggerKind: 0 };
  const first = editor.general.provider.provideCompletionItems(editor.document, new editor.Position(beta, editor.lines[beta].length), token, ctrlSpace);
  await started;
  const second = await editor.general.provider.provideCompletionItems(editor.document, new editor.Position(alpha, editor.lines[alpha].length), token, ctrlSpace);
  assert.equal(cancelled, true, 'the older request was cancelled when the newer query started');
  assert.equal(firstToken.isCancellationRequested, true);
  assert.equal(editor.calls.length, 2);
  assert.ok(second.some(i => i.label === 'an empty table'));
  assert.ok(!second.some(i => i.label === 'an empty list'));
  const firstItems = await first;
  assert.ok(!firstItems.some(i => i.label === 'an empty list'));
  assert.ok(!firstItems.some(i => i.label === 'an empty table'));
});
