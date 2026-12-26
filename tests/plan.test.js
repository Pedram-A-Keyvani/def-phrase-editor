// Writing from a plan: node --test tests/plan.test.js
// The parts are tried alone; the panel is tried with the compiler and library beside this folder
// (def-phrase and def-phrase-lib, as when working on them) and a stand-in for VS Code's webview.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const lib = require('../lib');
const { WorkspaceEdit } = require('./edits');
const { planPage } = require('../plan');

const output = JSON.stringify({
  plan: 'ask for a number. remove it. say it',
  steps: [
    { step: 'ask for a number', depth: 0, found: true, lines: [{ line: 'ask for number', uses: [] }], left: [], phrases: [] },
    { step: 'remove it', depth: 0, found: false, lines: [{ line: 'number', uses: [] }], left: ['remove'],
      phrases: [{ phrase: 'remove ITEM from LIST', use: 'lib/lists', does: 'Removes ITEM from the list LIST.', examples: [] }] },
    { step: 'if it is big, say it', depth: 1, found: true, lines: [{ line: 'number > 10?', uses: ['lib/comparison'] }, { line: '    say number', uses: [] }], left: [], phrases: [] },
  ],
});

test('the steps of `def-phrase plan --json`: the lines of a step it says, a guess of one it does not', () => {
  const steps = lib.parsePlan(output);
  assert.equal(steps.length, 3);
  assert.deepEqual(steps[0], { step: 'ask for a number', depth: 0, found: true, text: 'ask for number', uses: [], guess: '', left: [], phrases: [], use: true, said: '', define: '', lineFor: '', lineUses: [], literal: '', describe: '' });
  assert.equal(steps[1].text, '', 'a step no phrase says has no lines to write');
  assert.equal(steps[1].guess, 'number');
  assert.equal(steps[2].text, 'number > 10?\n    say number');
  assert.deepEqual(steps[2].uses, ['lib/comparison']);
  assert.equal(lib.parsePlan('there is no command'), null);
  assert.equal(lib.parsePlan('{"query": "x"}'), null);
});

test('a phrase taken for a step: its words to fill in, and the resource it needs', () => {
  const steps = lib.parsePlan(output);
  const taken = lib.withPhrase(steps[1], steps[1].phrases[0]);
  assert.equal(taken.text, 'remove ITEM from LIST');
  assert.deepEqual(taken.uses, ['lib/lists']);
  assert.equal(taken.found, true);
  // a phrase found by meaning carries the whole line for the step and every resource it reads with
  const unsaid = { ...steps[1], define: 'beta is an empty widget', describe: 'describe how you want to beta is an empty widget', guess: '"beta" is empty', left: ['widget'], said: 'no phrase says this yet' };
  const meant = lib.withPhrase(unsaid, { phrase: 'an empty table', use: 'lib/tables', line: 'beta is an empty table', uses: ['lib/tables', 'lib/forms'] });
  assert.equal(meant.text, 'beta is an empty table');
  assert.deepEqual(meant.uses, ['lib/tables', 'lib/forms']);
  assert.equal(meant.define, '');
  assert.equal(meant.describe, '');
  assert.equal(meant.guess, '');
  assert.deepEqual(meant.left, []);
  assert.equal(lib.planDraft([meant]).uses.includes('lib/forms'), true);
});

test('the draft: the lines of each step under its depth, a step no phrase says as a comment, and the resources', () => {
  const steps = lib.parsePlan(output);
  const unsaid = ['', 'remove it', 'no phrase says this yet; the closest:', '    remove ITEM from LIST            resource lib/lists', '-------------------------------------------------------'];
  assert.deepEqual(lib.planDraft(steps).lines, [
    'ask for number', ...unsaid, '',
    '    number > 10?', '        say number',
  ], 'the lines say what they do: no comment over them');
  const draft = lib.planDraft(steps, { comments: true });
  assert.deepEqual(draft.lines, [
    'ask for a number', '----------------', 'ask for number', ...unsaid, '',
    '    if it is big, say it', '    --------------------', '    number > 10?', '        say number',
  ]);
  assert.deepEqual(draft.owners, [0, 0, 0, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2]);
  assert.deepEqual(draft.uses, ['lib/comparison']);
  // without the plan as comments; a step left out; a step that does not read, as a comment
  steps[0].use = false, steps[2].commented = true;
  assert.deepEqual(lib.planDraft(steps, { comments: false }), {
    lines: [...unsaid.slice(1), '', '    number > 10?', '        say number', '    --------------'], owners: [1, 1, 1, 1, 1, 2, 2, 2], uses: [],
  });
  assert.equal(lib.stepOfProblem([0, 0, 1], 5, 6), 0);
  assert.equal(lib.stepOfProblem([0, 0, 1], 5, 7), 1);
  assert.equal(lib.stepOfProblem([0, 0, 1], 5, 4), -1, 'above the draft: the file\'s own line');
  assert.equal(lib.stepOfProblem([0, 0, 1], 5, 8), -1);
});

test('the page shows the plan it is given, and its script is JavaScript', () => {
  const page = planPage({ nonce: 'n1', cspSource: 'vscode-resource:', plan: 'say </script> "hi"', file: 'a.def' });
  assert.match(page, /script-src 'nonce-n1'/);
  assert.match(page, /Write into a\.def/);
  assert.ok(!page.includes('say </script>'), 'the plan cannot end the script');
  const script = /<script nonce="n1">([\s\S]*)<\/script>/.exec(page)[1];
  assert.doesNotThrow(() => new Function(script));
  assert.ok(script.includes('const state = kept && kept.asked === "say \\u003c/script> \\"hi\\"" ? kept : { asked: '), 'the panel shown again for another plan starts afresh, not with the last one');
});

// ---- the panel, with the compiler
const compiler = path.join(__dirname, '..', '..', 'def-phrase', require('../lib').COMPILER);
const library = path.join(__dirname, '..', '..', 'def-phrase-lib');
const ready = fs.existsSync(compiler) && fs.existsSync(library);

test('Write from a plan: the selected plan is written a step at a time, checked, and written into the file', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-plan-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `start a.def\nneeds github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = path.join(app, 'a.def');
  let text = 'ask for the height and the weight\nthe bmi is the weight divided by the height squared\nsay the bmi rounded to 1 place\n---------------------------------------------------\nsay "done"\n\nresources\n    lib/languages/def\n    lib/console\n';
  fs.writeFileSync(file, text);
  const lines = () => text.split('\n');
  const uri = { fsPath: file, toString: () => file, scheme: 'file' };
  const document = {
    uri, languageId: 'def-phrase', isDirty: false, get lineCount() { return lines().length; },
    getText: range => range ? lines().slice(range.start.line, range.end.line).join('\n') + (range.end.character === 0 ? '\n' : '') : text,
    lineAt: n => ({ text: lines()[n] }),
  };
  class Range { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }
  class Position { constructor(line, character) { this.line = line; this.character = character; } }
  class Selection { constructor(start, end) { this.start = start; this.end = end; } }
  const posted = [], logged = [];
  let receive, html = '';
  const panel = {
    webview: {
      cspSource: 'vscode-resource:', set html(page) { html = page; }, get html() { return html; },
      postMessage: async message => { posted.push(message); return true; },
      onDidReceiveMessage: handler => { receive = handler; },
    },
    onDidDispose: () => {}, reveal: () => {},
  };
  const anything = () => {
    const thing = new Proxy(function () {}, { get: (t, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing, apply: () => thing, construct: () => thing });
    return thing;
  };
  const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });
  const commands = {};
  const stand = deep({
    Range, Position, Selection, ViewColumn: { One: 1, Beside: -2 },
    WorkspaceEdit,
    commands: deep({ registerCommand: (name, run) => { commands[name] = run; return anything(); } }),
    window: deep({
      activeTextEditor: { document, selection: { start: { line: 0, character: 0 }, end: { line: 4, character: 0 }, isEmpty: false } },
      createWebviewPanel: () => panel,
      showTextDocument: async () => ({ revealRange: () => {} }),
      showInformationMessage: async message => { throw new Error(message); },
      showErrorMessage: async message => { throw new Error(message); },
      createOutputChannel: () => ({ appendLine: line => logged.push(line) }),
    }),
    workspace: deep({
      isTrusted: true, textDocuments: [document], workspaceFolders: [],
      getConfiguration: () => ({ get: (key, fallback) => key === 'compiler' ? compiler : key === 'checkForUpdates' ? false : fallback }),
      openTextDocument: async () => document,
      applyEdit: async edit => { text = edit.applied(text); return true; },
    }),
  });
  const original = Module.prototype.require;
  Module.prototype.require = function (name) { return name === 'vscode' ? stand : original.apply(this, arguments); };
  delete require.cache[require.resolve('../extension')];
  const extension = require('../extension');
  Module.prototype.require = original;
  extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '0' } } });

  await commands['def-phrase.writeFromPlan']();
  assert.match(html, /ask for the height and the weight\\nthe bmi/, 'the selected comment is the plan, without its marks');
  await receive({ suggest: 'ask for the height and the weight\nthe bmi is the weight divided by the height squared\nsay the bmi rounded to 1 place\nkeep the numbers that are odd' });
  const steps = posted.pop().steps;
  assert.deepEqual(steps.map(s => s.text), ['ask for height\nask for weight', 'bmi is weight / height squared', 'say bmi rounded to 1 place', '']);
  assert.ok(steps[3].phrases.length === 0 || steps[3].phrases.every(p => p.phrase), 'a step no phrase says lists the closest');

  await receive({ check: steps, comments: true });
  assert.deepEqual(posted.pop(), { statuses: [null, null, null, undefined], note: '' }, 'every step it wrote reads in the file');
  const wrong = steps.map(s => ({ ...s }));
  wrong[1].text = 'bmi is weight / heigth squared';
  const checked = posted.length;
  await receive({ check: wrong, comments: true });
  const { statuses } = posted[checked];
  assert.equal(statuses[0], null);
  assert.match(statuses[1], /heigth/, 'the step the compiler stops at is told what it said');
  assert.match(statuses[2], /bmi is not set/, 'the steps after it are checked too, without its lines');

  await receive({ insert: steps.slice(0, 3), comments: false });
  assert.equal(text, 'ask for height\nask for weight\nbmi is weight / height squared\nsay bmi rounded to 1 place\nsay "done"\n\nresources\n    lib/languages/def\n    lib/console\n    lib/forms\n    lib/math\n');
  assert.deepEqual(fs.readdirSync(app).sort(), ['a.def', 'package.txt'], 'the tried files are gone');
  assert.deepEqual(logged.filter(line => /plan panel/.test(line)), [], 'nothing failed');
});

test('a plan step with no phrase gets installed phrases by meaning, checked with the compiler and its resources', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-plan-meaning-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `start a.def\nneeds github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = path.join(app, 'a.def');
  let text = 'beta is an empty widget\ngamma is an empty gadget\n-------------------------------------\n\nresources\n    lib/languages/def\n    lib/console\n';
  fs.writeFileSync(file, text);
  const lines = () => text.split('\n');
  const uri = { fsPath: file, toString: () => file, scheme: 'file' };
  const document = {
    uri, languageId: 'def-phrase', isDirty: false, get lineCount() { return lines().length; },
    getText: range => range ? lines().slice(range.start.line, range.end.line).join('\n') + (range.end.character === 0 ? '\n' : '') : text,
    lineAt: n => ({ text: lines()[n] }),
  };
  class Range { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }
  class Position { constructor(line, character) { this.line = line; this.character = character; } }
  class Selection { constructor(start, end) { this.start = start; this.end = end; } }
  const posted = [], asked = [];
  let receive, suggestByMeaning = false;
  const panel = {
    webview: {
      cspSource: 'vscode-resource:', set html(page) {}, get html() { return ''; },
      postMessage: async message => { posted.push(message); return true; },
      onDidReceiveMessage: handler => { receive = handler; },
    },
    onDidDispose: () => {}, reveal: () => {},
  };
  const model = {
    name: 'Stand-in',
    sendRequest: async messages => {
      const prompt = messages.at(-1);
      asked.push(prompt);
      const answer = /# Line\ngamma is an empty gadget/.test(prompt) ? '```text\nan empty list\n```' : '```text\nan empty table\n```';
      return { text: (async function* () { yield answer; })() };
    },
  };
  class CancellationTokenSource { constructor() { this.token = { isCancellationRequested: false }; } }
  const anything = () => {
    const thing = new Proxy(function () {}, { get: (t, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing, apply: () => thing, construct: () => thing });
    return thing;
  };
  const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });
  const commands = {};
  const stand = deep({
    Range, Position, Selection, ViewColumn: { One: 1, Beside: -2 }, WorkspaceEdit, CancellationTokenSource,
    LanguageModelChatMessage: { User: text => text, Assistant: text => text },
    lm: deep({ selectChatModels: async () => [model] }),
    commands: deep({ registerCommand: (name, run) => { commands[name] = run; return anything(); } }),
    window: deep({
      activeTextEditor: { document, selection: { start: { line: 0, character: 0 }, end: { line: 3, character: 0 }, isEmpty: false } },
      createWebviewPanel: () => panel,
      showTextDocument: async () => ({ revealRange: () => {} }),
      showInformationMessage: async message => { throw new Error(message); },
      showErrorMessage: async message => { throw new Error(message); },
      createOutputChannel: () => ({ appendLine: () => {} }),
    }),
    workspace: deep({
      isTrusted: true, textDocuments: [document], workspaceFolders: [],
      getConfiguration: () => ({ get: (key, fallback) => key === 'compiler' ? compiler : key === 'suggestByMeaning' ? suggestByMeaning : key === 'checkForUpdates' ? false : fallback }),
      findFiles: async () => [], openTextDocument: async () => document,
      applyEdit: async edit => { text = edit.applied(text); return true; },
    }),
  });
  const original = Module.prototype.require;
  Module.prototype.require = function (name) { return name === 'vscode' ? stand : original.apply(this, arguments); };
  delete require.cache[require.resolve('../extension')];
  const extension = require('../extension');
  Module.prototype.require = original;
  extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '0' } } });

  await commands['def-phrase.writeFromPlan']();
  await receive({ suggest: 'beta is an empty widget\ngamma is an empty gadget' });
  const plain = posted.pop().steps;
  assert.equal(asked.length, 0, 'with the setting off no model is asked');
  assert.ok(plain.every(step => !step.phrases.some(p => p.line)), 'deterministic plan stays as it was');

  suggestByMeaning = true;
  await receive({ suggest: 'beta is an empty widget\ngamma is an empty gadget' });
  const enriched = posted.pop().steps;
  assert.equal(asked.length, 2, 'each step no phrase says is asked once');
  assert.match(asked[0], /# Line\nbeta is an empty widget/);
  assert.match(asked[0], /- an empty table — resource lib\/tables/);
  assert.match(asked[1], /# Line\ngamma is an empty gadget/);
  assert.match(asked[1], /- an empty list — resource lib\/lists/);
  const table = enriched[0].phrases.find(p => p.phrase === 'an empty table');
  const list = enriched[1].phrases.find(p => p.phrase === 'an empty list');
  assert.ok(table && list, 'only the picked installed phrases are added');
  assert.equal(table.line, 'beta is an empty table');
  assert.equal(list.line, 'gamma is an empty list');
  for (const [pick, libs] of [[table, ['lib/tables', 'lib/forms']], [list, ['lib/lists', 'lib/forms']]])
    for (const use of libs) assert.ok(pick.uses.includes(use), `the whole line needs ${use}`);

  await receive({ take: { step: enriched[0], phrase: table }, at: 0 });
  const taken = posted.pop().taken;
  assert.equal(taken.text, 'beta is an empty table');
  assert.deepEqual([...taken.uses].sort(), ['lib/forms', 'lib/tables']);
  assert.equal(taken.define, '');
  assert.equal(lib.planDraft([taken]).uses.includes('lib/forms'), true);
});

test('the plan at the cursor: the comment it is on, or just above it; not the comment over a word', () => {
  const lines = ['say 0', '', '    ask for a number', '      say it', '    say it twice', '    ---', '', 'Gives N.', '---', 'def twice N', '    N * 2'];
  assert.deepEqual(lib.planBlockAt(lines, 3), { from: 2, to: 6, indent: '    ', plan: 'ask for a number\n  say it\nsay it twice' });
  assert.deepEqual(lib.planBlockAt(lines, 6), lib.planBlockAt(lines, 3), 'the empty line below it');
  assert.equal(lib.planBlockAt(lines, 0), null);
  assert.equal(lib.planBlockAt(lines, 1), null);
  assert.equal(lib.planBlockAt(lines, 7), null, 'what a word does');
  assert.equal(lib.planBlockAt(['Adds one.', 'Example: 1 + 1', '---', ''], 0), null);
  assert.equal(lib.planBlockAt(['ask for a number', '---', 'ask for number'], 0), null, 'a step written already');
  assert.equal(lib.planBlockAt(['say 1', '', 'ask for a number', '---'], 2).plan, 'ask for a number', 'at the end of the file');
  assert.equal(lib.planBlockAt(['What the file is.', '===', ''], 0), null, 'what the file is');
});

test('the lines a plan drafted: the resources they need, then the lines of each step', () => {
  const drafted = lib.planLines(output);
  assert.deepEqual(drafted.lines, ['ask for number', '', 'remove it', 'no phrase says this yet; the closest:', '    remove ITEM from LIST            resource lib/lists', '-------------------------------------------------------', '', '    number > 10?', '        say number', '', 'resources', '    lib/comparison']);
  assert.deepEqual([drafted.steps, drafted.unsaid], [3, 1]);
  assert.equal(lib.planLines('no command'), null);
});

test('Ctrl+Space on a plan written as a comment offers it written as lines, and the panel', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-plan-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `start a.def\nneeds github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = path.join(app, 'a.def');
  let text = 'ask for the height and the weight\nsay the weight divided by the height squared\n--------------------------------------------\n\nsay "done"\n\nresources\n    lib/languages/def\n    lib/console\n';
  fs.writeFileSync(file, text);
  const lines = () => text.split('\n');
  const uri = { fsPath: file, toString: () => file, scheme: 'file' };
  const document = {
    uri, fileName: file, languageId: 'def-phrase', isDirty: false, version: 1, get lineCount() { return lines().length; },
    getText: () => text, lineAt: n => ({ text: lines()[n] }),
  };
  class Range { constructor(a, b, c, d) { if (d === undefined) this.start = a, this.end = b; else this.start = { line: a, character: b }, this.end = { line: c, character: d }; } }
  class Position { constructor(line, character) { this.line = line; this.character = character; } }
  class CompletionItem { constructor(label, kind) { this.label = label; this.kind = kind; } }
  class MarkdownString { appendCodeblock(code) { this.value = code; return this; } }
  const anything = () => {
    const thing = new Proxy(function () {}, { get: (t, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing, apply: () => thing, construct: () => thing });
    return thing;
  };
  const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });
  const providers = [], commands = {};
  const stand = deep({
    Range, Position, CompletionItem, MarkdownString, CompletionItemKind: { Snippet: 27, Event: 22 }, CompletionTriggerKind: { Invoke: 0, TriggerCharacter: 1 },
    Uri: { parse: () => uri },
    WorkspaceEdit,
    commands: deep({ registerCommand: (name, run) => { commands[name] = run; return anything(); } }),
    languages: deep({ getDiagnostics: () => [], registerCompletionItemProvider: (selector, provider, ...characters) => { providers.push({ provider, characters }); return anything(); } }),
    workspace: deep({
      isTrusted: true, textDocuments: [document], workspaceFolders: [],
      getConfiguration: () => ({ get: (key, fallback) => key === 'compiler' ? compiler : key === 'checkForUpdates' ? false : fallback }),
      findFiles: async () => [], openTextDocument: async () => document,
      applyEdit: async edit => { text = edit.applied(text); return true; },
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
  const token = { isCancellationRequested: false };
  assert.deepEqual(await typing.provider.provideCompletionItems(document, new Position(1, 10), token, { triggerKind: 1 }), [], 'typing in a comment asks nothing');
  const items = await typing.provider.provideCompletionItems(document, new Position(3, 0), token, { triggerKind: 0 });
  assert.deepEqual(items.map(i => i.label), ['Write this plan: 2 steps', 'Open this plan in the panel…']);
  assert.equal(items[0].detail, 'def-phrase plan: the lines in place of the plan · adds lib/math');
  assert.match(items[0].documentation.value, /say weight \/ height squared/);
  assert.equal(items[1].command.command, 'def-phrase.writeFromPlan');
  await commands[items[0].command.command](...items[0].command.arguments);
  assert.equal(text, 'ask for height\nask for weight\nsay weight / height squared\n\nsay "done"\n\nresources\n    lib/languages/def\n    lib/console\n    lib/math\n');
  // on a line of code, Ctrl+Space lists the other suggestions
  assert.deepEqual(await typing.provider.provideCompletionItems(document, new Position(4, 3), token, { triggerKind: 0 }), []);
});

test('a plan shows what it can do where the program goes on, and in a file with only its resources', () => {
  assert.deepEqual(lib.planLenses(['say 0', '', 'say 1', '', 'ask for a number', 'say it', '---', '', 'resources', '    lib/console', '']),
    [{ line: 4, block: { from: 4, to: 7, indent: '', plan: 'ask for a number\nsay it' } }]);
  assert.deepEqual(lib.planLenses(['resources', '    lib/languages/def', '']), [{ line: 0, start: true }]);
  assert.deepEqual(lib.planLenses(['Chance.', '===', '', 'resources', '    lib/console', '']), [{ line: 2, start: true }], 'after what the file is');
  assert.deepEqual(lib.planLenses(['Chance.', '===', '', 'say 1', '', 'resources', '    lib/console']), [], 'what the file is');
  assert.deepEqual(lib.planLenses(['say 0', 'the rest', '---', 'say 1', '']), [], 'a comment over the lines says what they do');
  // none in a library or a sample: their comments say what words and lines do
  for (const root of [path.join(__dirname, '..', '..', 'def-phrase-lib'), path.join(__dirname, '..', '..', 'def-phrase-sample')]) {
    if (!fs.existsSync(root)) continue;
    for (const folder of [root, ...fs.readdirSync(root).map(d => path.join(root, d)).filter(d => fs.statSync(d).isDirectory() && !d.endsWith('.git'))])
      for (const name of fs.readdirSync(folder).filter(f => f.endsWith('.def')))
        assert.deepEqual(lib.planLenses(fs.readFileSync(path.join(folder, name), 'utf8').split('\n')), [], name);
  }
});

for (const [ends, name] of [['\n', 'LF'], ['\r\n', 'CRLF, as on Windows']]) test(`Write this plan, over a plan at the end of a file, writes its lines in its place (line ends: ${name})`, { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-plan-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `start a.def\nneeds github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = path.join(app, 'a.def');
  let text = 'say "hi"\n\nset total to 0\nrepeat 3 times, add 5 to the total\nsay the total\n---\n\nresources\n    lib/languages/def\n    lib/console\n';
  fs.writeFileSync(file, text);
  const uri = { fsPath: file, toString: () => file, scheme: 'file' };
  const document = { uri, languageId: 'def-phrase', isDirty: false, get lineCount() { return text.split('\n').length; }, getText: () => text.replace(/\n/g, ends), lineAt: n => ({ text: text.split('\n')[n] }) };
  class Range { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }
  class CodeLens { constructor(range, command) { this.range = range; this.command = command; } }
  const anything = () => {
    const thing = new Proxy(function () {}, { get: (t, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing, apply: () => thing, construct: () => thing });
    return thing;
  };
  const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });
  const lenses = [], commands = {};
  const stand = deep({
    Range, CodeLens, Uri: { parse: () => uri }, ProgressLocation: { Notification: 15 },
    WorkspaceEdit,
    commands: deep({ registerCommand: (name, run) => { commands[name] = run; return anything(); } }),
    languages: deep({ registerCodeLensProvider: (selector, provider) => { lenses.push(provider); return anything(); } }),
    workspace: deep({
      isTrusted: true, textDocuments: [document], workspaceFolders: [],
      getConfiguration: () => ({ get: (key, fallback) => key === 'compiler' ? compiler : key === 'checkForUpdates' ? false : fallback }),
      openTextDocument: async () => document, applyEdit: async edit => { text = edit.applied(text); return true; },
    }),
    window: deep({ createOutputChannel: () => ({ appendLine: () => {} }), withProgress: async (options, work) => work(), showErrorMessage: async message => { throw new Error(message); } }),
  });
  const original = Module.prototype.require;
  Module.prototype.require = function (name) { return name === 'vscode' ? stand : original.apply(this, arguments); };
  delete require.cache[require.resolve('../extension')];
  const extension = require('../extension');
  Module.prototype.require = original;
  extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '0' } } });

  const shown = lenses.flatMap(provider => provider.provideCodeLenses(document) || []);
  assert.deepEqual(shown.map(lens => [lens.range.start.line, lens.command.title]), [[2, '$(sparkle) Write this plan'], [2, 'Open in the plan panel']]);
  await commands[shown[0].command.command](...shown[0].command.arguments);
  assert.equal(text, 'say "hi"\n\ntotal is 0\nrepeat 3 times\n    total is total + 5\nsay total\n\nresources\n    lib/languages/def\n    lib/console\n    lib/forms\n    lib/math\n');
  assert.deepEqual(lenses.flatMap(provider => provider.provideCodeLenses(document) || []), [], 'written: no plan left');
});

test('a new word a plan proposes is a def over the program, its body what to describe, and its line in the step\'s place', () => {
  const output = JSON.stringify({
    plan: 'ask for the height and the weight, and calculate the BMI', draft: '', uses: [],
    steps: [
      { step: 'ask for the height and the weight', depth: 0, found: true, lines: [{ line: 'ask for height', uses: [] }, { line: 'ask for weight', uses: [] }], left: [], phrases: [] },
      { step: 'calculate the BMI', depth: 0, found: false, lines: [], left: ['BMI'], phrases: [], define: 'BMI of HEIGHT and WEIGHT', line_for: 'bmi is BMI of height and weight', line_uses: ['lib/flags'], literal: 'BMI', describe: 'describe how you want to calculate BMI' },
      { step: 'say the BMI', depth: 0, found: true, lines: [{ line: 'say "The BMI is: " bmi', uses: ['lib/joined'] }], left: [], phrases: [] },
    ],
  });
  const planned = lib.planLines(output);
  assert.deepEqual(planned.lines, [
    'def[literal BMI] BMI of HEIGHT and WEIGHT', '    describe how you want to calculate BMI', '    --------------------------------------', '',
    'ask for height', 'ask for weight', 'bmi is BMI of height and weight', 'say "The BMI is: " bmi',
    '', 'resources', '    lib/flags', '    lib/joined',
  ]);
  assert.equal(planned.unsaid, 0, 'the new word is written: its body is described in the def');
});
