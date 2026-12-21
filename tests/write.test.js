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

test('the lines `def-phrase find` writes, with the `use` lines each needs', () => {
  const output = 'write:\n'
    + '    it > 10?                                 use lib/comparison\n'
    + '        say "too big"                        \n'
    + '    price rounded to 2 places                use lib/math, use lib/text\n'
    + '\nphrases:\nsum of NUMBERS                           lists.def:36  use lib/lists\n';
  assert.deepEqual(lib.parseFind(output), [
    { text: 'it > 10?', uses: ['use lib/comparison'] },
    { text: '    say "too big"', uses: [] },
    { text: 'price rounded to 2 places', uses: ['use lib/math', 'use lib/text'] },
  ]);
  assert.deepEqual(lib.parseFind('sum of NUMBERS   lists.def:36\n'), []);
});

test("a model's answer: the lines of its block, else all of it", () => {
  assert.deepEqual(lib.linesFromReply('Here:\n```def\nuse lib/lists\nsay sum of xs  \n```\nDone.'), ['use lib/lists', 'say sum of xs']);
  assert.deepEqual(lib.linesFromReply('\nsay 1\n'), ['say 1']);
});

test('the lines take the place of the old ones, under their indent, and their `use` lines go with the others', () => {
  const made = lib.withLines('use lib/console\n\nxs is [1]\nsay xs\n', 3, 4, ['use lib/lists', 'say sum of xs', 'say 2'], '    ', ['use lib/forms']);
  assert.equal(made.text, 'use lib/console\nuse lib/forms\nuse lib/lists\n\nxs is [1]\n    say sum of xs\n    say 2\n');
  assert.equal(made.first, 5);
  assert.equal(made.count, 2);
  assert.equal(lib.withLines('use lib/lists\nsay 1\n', 1, 1, ['use lib/lists', 'say 2']).text, 'use lib/lists\nsay 2\nsay 1\n');
});

test('the model is told the phrases, the file with the place marked, the finder\'s lines and its earlier tries', () => {
  const prompt = lib.writePrompt({
    request: 'say the sum', file: 'a.def', text: 'use lib/console\n\nsay 1', line: 1, index: '- `sum of NUMBERS`',
    found: [{ text: 'say sum of xs', uses: ['use lib/lists'] }], tried: [{ lines: ['say summ of xs'], error: 'no word fits it' }],
  });
  assert.match(prompt, /- `sum of NUMBERS`/);
  assert.match(prompt, /use lib\/console\n<<< HERE >>>\nsay 1/);
  assert.match(prompt, /`say sum of xs` needs `use lib\/lists`/);
  assert.match(prompt, /say summ of xs\n```\nThe compiler said: no word fits it/);
  assert.match(prompt, /# Write\nsay the sum$/);
});

test('the model is told the line as it is written and what the compiler said of it', () => {
  const prompt = lib.writePrompt({
    request: 'bmi is good if weight / height is bigger than 25', file: 'a.def', text: 'use lib/console\n', line: 1, index: '- `A is bigger than B`',
    found: [], before: { lines: ['bmi is "good" if weight / height is bigger than 25 otherwise is "bad"'], error: 'if is not set before this line' },
  });
  assert.match(prompt, /which do not read\n```def\nbmi is "good" if weight \/ height is bigger than 25 otherwise is "bad"\n```\nThe compiler said: if is not set before this line/);
  assert.match(prompt, /every library, not only the ones the file uses/);
  assert.doesNotMatch(lib.writePrompt({ request: 'x', file: 'a.def', text: '', line: 0, index: '', found: [] }), /which do not read/);
});

// ---- the command
const compiler = path.join(__dirname, '..', '..', 'def-phrase', 'def-phrase');
const library = path.join(__dirname, '..', '..', 'def-phrase-lib');
const ready = fs.existsSync(compiler) && fs.existsSync(library);

test('Write a line from words offers the lines that read, the model\'s first, and writes the one picked', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-write-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `start a.def\nneeds github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = path.join(app, 'a.def');
  fs.writeFileSync(file, 'use lib/languages/def\nuse lib/console\nuse lib/forms\n\nnumbers is [1, 2, 3]\nsay the sum of the numbers\n');
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const document = {
    uri: { fsPath: file, toString: () => file }, languageId: 'def-phrase', isDirty: false, lineCount: lines.length,
    getText: range => range ? lines.slice(range.start.line, range.end.line + 1).join('\n') : lines.join('\n'),
    lineAt: n => ({ text: lines[n] }),
  };
  const asked = [], guides = [], offered = [], edits = [];
  const answers = ['```def\nsay summ of numbers\n```', '```def\nuse lib/lists\nsay sum of numbers\n```'];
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
      activeTextEditor: { document, selection: { start: { line: 5 }, end: { line: 5, character: 0 }, isEmpty: true } },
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
  assert.equal(offered[0].description, 'Stand-in · adds use lib/lists');
  assert.equal(offered[0].detail, 'reads');
  assert.equal(offered[1].description, 'phrase finder · adds use lib/lists');
  assert.equal(offered[1].detail, 'reads');
  assert.equal(edits[0].applied(document.getText()), 'use lib/languages/def\nuse lib/console\nuse lib/forms\nuse lib/lists\n\nnumbers is [1, 2, 3]\nsay sum of numbers\n');
  assert.deepEqual(fs.readdirSync(app).sort(), ['a.def', 'package.txt'], 'the tried files are gone');
});

test('while typing: the steps together first, then each; a question keeps its lines; the line as typed is left out', () => {
  const found = [
    { text: 'add 3 to list', uses: ['use lib/lists'] },
    { text: 'it > 10?', uses: ['use lib/comparison'] },
    { text: '    say "big"', uses: [] },
  ];
  assert.deepEqual(lib.lineCompletions(found, 'add 3 to the list, if it is more than 10 say big'), [
    { label: 'add 3 to list  ⏎  it > 10?  ⏎  say "big"', lines: ['add 3 to list', 'it > 10?', '    say "big"'], uses: ['use lib/lists', 'use lib/comparison'] },
    { label: 'add 3 to list', lines: ['add 3 to list'], uses: ['use lib/lists'] },
    { label: 'it > 10?  ⏎  say "big"', lines: ['it > 10?', '    say "big"'], uses: ['use lib/comparison'] },
  ]);
  assert.deepEqual(lib.lineCompletions([{ text: 'say sum of xs', uses: [] }], 'say sum of xs'), []);
});

test('while typing, the line is listed as the phrases write it, with the `use` lines it needs', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-typing-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `start a.def\nneeds github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = path.join(app, 'a.def');
  const text = 'use lib/languages/def\nuse lib/console\nuse lib/forms\n\nnumbers is [1, 2, 3]\n    say the sum of the numbers\n';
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
  const items = await typing.provider.provideCompletionItems(document, new Position(5, lines[5].length), token, {});
  assert.equal(items[0].label, 'say sum of numbers');
  assert.equal(items[0].insertText, 'say sum of numbers');
  assert.equal(items[0].filterText, 'say the sum of the numbers');
  assert.deepEqual([items[0].range.start.character, items[0].range.end.character], [4, lines[5].length]);
  assert.equal(items[0].detail, 'def-phrase: as the phrases write it · adds use lib/lists');
  assert.deepEqual(items[0].additionalTextEdits, [{ at: new Position(3, 0), inserted: 'use lib/lists\n' }]);
  // one word, a comment: nothing is asked
  const one = { ...document, lineAt: () => ({ text: 'say' }) };
  assert.deepEqual(await typing.provider.provideCompletionItems(one, new Position(5, 3), token, {}), []);
  const comment = { ...document, lineAt: () => ({ text: '// say the sum' }) };
  assert.deepEqual(await typing.provider.provideCompletionItems(comment, new Position(5, 14), token, {}), []);
});

test('find --json: the ranked phrases, each with its use line, comment and examples', () => {
  const output = JSON.stringify({
    query: 'open a file',
    write: [{ line: 'say sum', uses: ['use lib/lists'] }],
    parts: [{
      part: 'open a file',
      phrases: [{
        phrase: 'file PATH exists', file: '/x/files.def', line: 102, use: 'use lib/files',
        does: 'True if there is a file at PATH.', examples: [{ line: 'file "a.txt" exists', gives: 'True' }], kinds: ['given value'],
      }],
    }],
  });
  assert.deepEqual(lib.parseFindJson(output), {
    query: 'open a file',
    write: [{ text: 'say sum', uses: ['use lib/lists'] }],
    phrases: [{
      phrase: 'file PATH exists', file: '/x/files.def', line: 102, use: 'use lib/files',
      does: 'True if there is a file at PATH.', examples: [{ line: 'file "a.txt" exists', gives: 'True' }], kinds: ['given value'],
    }],
  });
  assert.equal(lib.parseFindJson('not json'), null);
});

test('Ctrl+Space on a code line lists the phrases the find index ranks for what is typed, not the whole library', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-ctrl-space-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `start a.def\nneeds github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = path.join(app, 'a.def');
  const text = 'use lib/languages/def\nuse lib/console\n\nopen a file\nsay the sum of the numbers\n\nopen a file\n-----------\n\nsay "Hello"\n';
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
  const items = await general.provider.provideCompletionItems(document, new Position(3, lines[3].length), token, ctrlSpace);
  const labels = items.map(i => i.label);
  assert.ok(labels.includes('file PATH exists'), 'the phrases that fit the typed line are offered');
  assert.ok(!labels.includes('say VALUE') && !labels.includes('sum of NUMBERS'), 'unrelated phrases are not listed');
  assert.ok(items.length < 20, 'not almost all of the library');
  const fileItem = items.find(i => i.label === 'file PATH exists');
  assert.equal(fileItem.insertText.value, 'file ${1:PATH} exists');
  assert.equal(fileItem.filterText, 'open a file');
  assert.deepEqual([fileItem.range.start.line, fileItem.range.start.character, fileItem.range.end.line, fileItem.range.end.character], [3, 0, 3, lines[3].length]);
  assert.equal(fileItem.detail, 'def-phrase: files.def · adds use lib/files');
  assert.match(fileItem.documentation.value, /True if there is a file/);
  assert.match(fileItem.documentation.value, /file "no\/such\/file\.txt" exists/);
  assert.match(fileItem.documentation.value, /Needs `use lib\/files`/);
  assert.deepEqual(fileItem.additionalTextEdits, [{ at: new Position(2, 0), inserted: 'use lib/files\n' }]);
  // the line that `find` can write is offered too, from the line suggestions provider
  const written = await typing.provider.provideCompletionItems(document, new Position(4, lines[4].length), token, ctrlSpace);
  assert.equal(written[0].label, 'say sum of numbers');
  assert.equal(written[0].detail, 'def-phrase: as the phrases write it · adds use lib/lists');
  const ranked = await general.provider.provideCompletionItems(document, new Position(4, lines[4].length), token, ctrlSpace);
  assert.deepEqual(ranked.filter(i => i.kind === stand.CompletionItemKind.Function).map(i => i.label), ['say VALUE']);
  assert.equal(ranked.find(i => i.label === 'say VALUE').insertText.value, 'say ${1:VALUE}');
  // an empty line has nothing to rank: no wall of phrases
  const empty = await general.provider.provideCompletionItems(document, new Position(5, 0), token, ctrlSpace);
  assert.ok(empty.every(i => i.kind !== stand.CompletionItemKind.Function));
  // a comment asks the finder nothing
  const comment = await general.provider.provideCompletionItems(document, new Position(6, lines[6].length), token, ctrlSpace);
  assert.deepEqual(comment, []);
});
