// Writing a request with Copilot: node --test tests/loop.test.js
// A stand-in model answers; the compiler and library beside this folder check and run what it wrote.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { execFileSync } = require('node:child_process');
const lib = require('../lib');
const { WorkspaceEdit } = require('./edits');

const compiler = path.join(__dirname, '..', '..', 'def-phrase', require('../lib').COMPILER);
const library = path.join(__dirname, '..', '..', 'def-phrase-lib');
const ready = fs.existsSync(compiler) && fs.existsSync(library);

const request = 'take two points from user and show him the distance between them';
const answer = ['```def', 'The distance between two points.', '================================', '',
  '# The square of how far B is from A.', '# Example: difference squared of 1 and 4', '#          → 9', '---',
  'def difference squared of A and B', '    (B - A) squared', '',
  'The distance from the point X1, Y1 to the point X2, Y2, in the units of the points.', 'Example: distance from 0 0 to 3 4', '         → 5', '---',
  'def distance from X1 Y1 to X2 Y2', '    square root of (difference squared of X1 and X2 + difference squared of Y1 and Y2)', '',
  'ask for x1', 'ask for y1', 'ask for x2', 'ask for y2',
  'distance is distance from x1 y1 to x2 y2', 'say "The distance is: " distance', '',
  'resources', '    lib/languages/def', '    lib/console', '    lib/math', '    lib/forms', '    lib/joined', '```'].join('\n');
// what GPT-4o mini answered first: a word whose places are not in capitals, and C, JavaScript and Python in it
const first = ['```def',
  '# distance between two points', '# Example: distance between (1, 2) and (4, 6)', '#          → 5.0', '-----------------------------------',
  'def distance between Point1 and Point2', '    sqrt is (Point2.x - Point1.x) squared + (Point2.y - Point1.y) squared', '    sqrt(sqrt)', '',
  '# point structure', '-----------------------------------', 'def point with x and y', '    {x: x, y: y}', '',
  'ask for x1', 'ask for y1', 'ask for x2', 'ask for y2', 'Point1 is point with x1 and y1', 'Point2 is point with x2 and y2',
  'distance is distance between Point1 and Point2', 'say "The distance between the points is: " distance', '',
  'resources', '    lib/languages/def', '    lib/console', '    lib/math', '```'].join('\n');

test('a model\'s answer to a request: each new word, to describe in its def, with its body to take; then the program', () => {
  const read = lib.requestFromReply(answer);
  assert.deepEqual(read.words.map(w => w.phrase), ['difference squared of A and B', 'distance from X1 Y1 to X2 Y2']);
  assert.deepEqual(read.lines, ['ask for x1', 'ask for y1', 'ask for x2', 'ask for y2', 'distance is distance from x1 y1 to x2 y2', 'say "The distance is: " distance'], 'what the file is, the file says');
  const steps = lib.requestSteps(read, 'the program');
  assert.equal(steps[0].text, 'def difference squared of A and B\n    describe how you want to work out the difference squared of A and B\n    -------------------------------------------------------------------');
  assert.equal(steps[0].whole, 'The square of how far B is from A.\nExample: difference squared of 1 and 4\n         → 9\n--------------------------------------\ndef difference squared of A and B\n    (B - A) squared', 'a `#` before a comment\'s lines is taken out');
  assert.equal(lib.asChecked(steps)[1].text, steps[1].whole, 'it is checked with the body the model wrote');
  const prompt = lib.requestPrompt({ request, file: 'a.def', text: '\n', line: 0 });
  assert.match(prompt, /Work out what this means, not only its words/);
  assert.match(prompt, /on the page before this one/, 'the language is on its own page, sent first');
  assert.doesNotMatch(prompt, /# Phrases/);
});

test('the model asked is the one named, else the first Copilot lists', () => {
  const models = [{ id: 'gpt-4o-mini', family: 'gpt-4o-mini', name: 'GPT-4o mini' }, { id: 'claude-x', family: 'claude', name: 'Claude' }];
  assert.deepEqual(lib.modelsInOrder(models).map(m => m.id), ['gpt-4o-mini', 'claude-x']);
  assert.deepEqual(lib.modelsInOrder(models, 'Claude').map(m => m.id), ['claude-x', 'gpt-4o-mini']);
  assert.deepEqual(lib.requestsOf('x\n\nRequest: say hi\n\n```def\nsay "hi"\n\nresources\n    lib/console\n```\n'), [{ request: 'say hi', program: 'say "hi"\n\nresources\n    lib/console\n' }]);
});

test('in a def\'s body, a new word it needs goes over the def', () => {
  const steps = lib.requestSteps(lib.requestFromReply('```def\nGives N doubled.\n---\ndef twice N\n    N * 2\n\ntwice WEIGHT\n```'), 'the body of def heavy WEIGHT', true);
  const text = 'def heavy WEIGHT\n    twice the weight\n    ---\n\nsay heavy 2\n\nresources\n    lib/languages/def\n';
  const made = lib.withSteps(text, 1, 3, lib.asChecked(steps), '    ');
  assert.equal(made.text, 'Gives N doubled.\n----------------\ndef twice N\n    N * 2\n\ndef heavy WEIGHT\n    twice WEIGHT\n\nsay heavy 2\n\nresources\n    lib/languages/def\n');
});
// what GPT-4o mini answered later: comments written with `#`, words of other languages, and the compiler's
// advice for names taken as words to set
const later = ['```def', 'Calculates the distance between two points.', '===========================================', '',
  '# sqrt', '# sqrt is the square root of', '# Example: sqrt of 25', '#          → 5.0', '# ---------------------------------',
  'set sqrt is the square root of', '',
  '# Gives', '# Gives is a phrase for describing output.', '# Example: Gives the result', '#          → result', '# ---------------------------------',
  'set Gives is a phrase for describing output', '',
  '# point structure', '# x is the x coordinate of a point.', '# y is the y coordinate of a point.', '# ---------------------------------',
  'set x is the x coordinate of a point', 'set y is the y coordinate of a point', 'def point with X and Y', '    {x: X, y: Y}', '',
  '# distance between two points', '# ---------------------------------',
  'def distance between point1 and point2', '    sqrt((point2.x - point1.x) squared + (point2.y - point1.y) squared)', '',
  'ask for X1', 'ask for Y1', 'ask for X2', 'ask for Y2', 'point1 is point with X1 and Y1', 'point2 is point with X2 and Y2',
  'distance is distance between point1 and point2', 'say "The distance between the points is " distance', '',
  'resources', '    lib/languages/def', '    lib/console', '    lib/math', '```'].join('\n');

// The plan panel of a.def, with REPLIES as what the model answers in turn: what was sent, posted and written
async function asked(replies) {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-request-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `start a.def\nneeds github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = path.join(app, 'a.def');
  let text = `${request}\n${'-'.repeat(request.length)}\n\nresources\n    lib/languages/def\n    lib/console\n`;
  fs.writeFileSync(file, text);
  const lines = () => text.split('\n');
  const uri = { fsPath: file, toString: () => file, scheme: 'file' };
  const document = {
    uri, languageId: 'def-phrase', isDirty: false, get lineCount() { return lines().length; },
    getText: () => text, lineAt: n => ({ text: lines()[n] }),
  };
  const sent = [];
  const model = {
    name: 'Stand-in',
    sendRequest: async messages => {
      sent.push(messages);
      const reply = replies.shift();
      return { text: (async function* () { yield reply; })() };
    },
  };
  class Range { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }
  class Position { constructor(line, character) { this.line = line; this.character = character; } }
  class Selection { constructor(start, end) { this.start = start; this.end = end; } }
  const posted = [], logged = [];
  let receive;
  const panel = {
    webview: { cspSource: 'vscode-resource:', html: '', postMessage: async message => { posted.push(message); return true; }, onDidReceiveMessage: handler => { receive = handler; } },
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
    Uri: { parse: () => uri },
    LanguageModelChatMessage: { User: text => ({ user: text }), Assistant: text => ({ model: text }) },
    lm: { selectChatModels: async () => [model] },
    CancellationTokenSource: class { constructor() { this.token = { isCancellationRequested: false }; } },
    WorkspaceEdit,
    commands: deep({ registerCommand: (name, run) => { commands[name] = run; return anything(); } }),
    window: deep({
      createWebviewPanel: () => panel,
      showTextDocument: async () => ({ revealRange: () => {} }),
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

  await commands['def-phrase.writeFromPlan']({ uri: file, from: 0, to: 2, copilot: true });
  await receive({ suggest: request });
  return { sent, posted, logged, file, receive, text: () => text, write: made => { text = made; } };
}

test('Write this plan with Copilot: one answer, after the language page; the compiler and the examples check it; the words are left to describe', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const { sent, posted, logged, file, receive, text: written } = await asked([answer]);
  const { steps, note } = posted.pop();
  assert.equal(sent.length, 1, 'one answer is taken');
  assert.equal(note, '', 'it all reads');
  assert.match(sent[0][0].user, /^# The kernel\n[\s\S]*\n# Writing def-phrase\n[\s\S]*\n# Phrases\n/, 'the kernel\'s page, the language\'s and the phrases come first');
  const shown = lib.requestsOf(sent[0][0].user);
  assert.equal(shown.length, 2, 'the page answers two requests');
  assert.deepEqual(sent[0].slice(1, 5), [{ user: `# Write\n${shown[0].request}` }, { model: '```def\n' + shown[0].program + '```' }, { user: `# Write\n${shown[1].request}` }, { model: '```def\n' + shown[1].program + '```' }], 'asked and answered, before this request');
  assert.match(sent[0].at(-1).user, /# Write\ntake two points from user[\s\S]*every line a phrase from the page\. Comments have no `#`\. A line no phrase says[^$]*No explanation\.$/, 'what an answer is, last');
  assert.deepEqual(steps.map(s => s.step), ['a new word: difference squared of A and B', 'a new word: distance from X1 Y1 to X2 Y2', 'the program']);

  await receive({ check: steps, comments: false });
  assert.deepEqual(posted.pop(), { statuses: [null, null, null], note: '' }, 'the program reads with the bodies the model wrote');

  const taken = steps.map((s, i) => (i === 0 ? { ...s, text: s.whole } : s));
  await receive({ insert: taken, comments: false });
  const text = written();
  assert.equal(text, [
    ...steps[0].whole.split('\n'), '',
    'def distance from X1 Y1 to X2 Y2', '    describe how you want to work out the distance from X1 Y1 to X2 Y2', '    ------------------------------------------------------------------', '',
    'ask for x1', 'ask for y1', 'ask for x2', 'ask for y2', 'distance is distance from x1 y1 to x2 y2', 'say "The distance is: " distance', '',
    'resources', '    lib/languages/def', '    lib/console', '    lib/math', '    lib/forms', '    lib/joined', ''].join('\n'));
  fs.writeFileSync(file, text);
  assert.throws(() => execFileSync(compiler, ['problems', file], { stdio: 'pipe' }), error => /has only a comment under it/.test(`${error.stdout}${error.stderr}`), 'until its body is described, the compiler says so');
  fs.writeFileSync(file, text.replace(/ {4}describe how.*\n {4}-+\n/, '    square root of ((X2 - X1) squared + (Y2 - Y1) squared)\n'));
  assert.equal(execFileSync(compiler, ['run', file], { input: '0\n0\n3\n4\n' }).toString().trim(), 'x1?    y1?    x2?    y2? The distance is: 5');
  assert.deepEqual(logged.filter(line => /plan panel|language model/.test(line)), [], 'nothing failed');
  assert.ok(logged.some(line => line.startsWith('Stand-in answered, ') && line.includes('def distance from X1 Y1 to X2 Y2')), 'the answer is in the output, as it was');
});

test('an example that gives another value is said, and the answer is kept', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const wrong = answer.replace('Example: distance from 0 0 to 3 4\n         → 5', 'Example: distance from 0 0 to 3 4\n         → 7');
  const { sent, posted } = await asked([wrong]);
  const { steps, note } = posted.pop();
  assert.equal(sent.length, 1);
  assert.equal(steps.length, 3);
  assert.match(note, /the example `distance from 0 0 to 3 4` gives 5, not 7/);
});

test('a new word whose places are in small letters is written with them in capitals, as the compiler says, not left as a comment', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const small = answer.replace('def distance from X1 Y1 to X2 Y2\n    square root of (difference squared of X1 and X2 + difference squared of Y1 and Y2)',
    'def distance from x1 y1 to x2 y2\n    square root of (difference squared of x1 and x2 + difference squared of y1 and y2)');
  assert.notEqual(small, answer);
  const { posted, file } = await asked([small]);
  const { steps, note } = posted.pop();
  assert.equal(note, '', 'it all reads');
  const text = program(steps);
  assert.match(text, /\ndef distance from X1 Y1 to X2 Y2\n    square root of \(difference squared of X1 and X2 \+ difference squared of Y1 and Y2\)\n/);
  assert.match(text, /\nask for x1\n[\s\S]*\ndistance is distance from x1 y1 to x2 y2\n/, 'the program\'s own names stay as they are');
  fs.writeFileSync(file, text);
  assert.equal(execFileSync(compiler, ['run', file], { input: '0\n0\n3\n4\n' }).toString().trim(), 'x1?    y1?    x2?    y2? The distance is: 5');
});

// The program the steps write in a.def, as checked: the words with the bodies the model wrote
function program(steps) {
  return lib.withSteps(`${request}\n${'-'.repeat(request.length)}\n\nresources\n    lib/languages/def\n    lib/console\n`, 0, 2, lib.asChecked(steps), '').text;
}

for (const [name, reply] of [['first', first], ['later', later]]) {
  test(`what does not read is left as a comment saying why, and the rest is kept (${name})`, { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
    const { sent, posted, file } = await asked([reply]);
    const { steps, note } = posted.pop();
    assert.equal(sent.length, 1, 'one answer is taken');
    assert.match(note, /^\d+ parts did not read and are left as a comment of its own words, a plan to write or to ask for again: `/);
    const text = program(steps);
    assert.doesNotMatch(text, /Still to write/, 'only its own words');
    fs.writeFileSync(file, text);
    execFileSync(compiler, ['problems', file], { stdio: 'pipe' }); // it reads
    if (name === 'later') {
      assert.match(note, /`# sqrt` \(a comment is plain lines with --- under them/, 'what the compiler said is in the note');
      assert.match(text, /\n\ndef point with X and Y\n    \{x: X, y: Y\}\n-+\n/, 'a def and its body, as a comment, an empty line over it');
      assert.match(text, /\nask for X1\n/, 'a line that reads stays');
    }
  });
}

// Make a new word for line LINE of TEXT with Copilot, the model answering REPLY: what the file is after, and what was said
async function wordMade(text, line, reply, part = {}) {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-word-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `start a.def\nneeds github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = path.join(app, 'a.def');
  fs.writeFileSync(file, text);
  const lines = () => text.split('\n');
  const uri = { fsPath: file, toString: () => file, scheme: 'file' };
  const document = { uri, languageId: 'def-phrase', isDirty: false, get lineCount() { return lines().length; }, getText: () => text, lineAt: n => ({ text: lines()[n] }) };
  const sent = [];
  const model = { name: 'Stand-in', sendRequest: async messages => { sent.push(messages); return { text: (async function* () { yield reply; })() }; } };
  class Range { constructor(a, b, c, d) { this.start = { line: a, character: b }; this.end = { line: c, character: d }; } }
  const said = [], asked = [];
  const anything = () => {
    const thing = new Proxy(function () {}, { get: (t, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing, apply: () => thing, construct: () => thing });
    return thing;
  };
  const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });
  const commands = {};
  const stand = deep({
    Range, Uri: { parse: () => uri },
    LanguageModelChatMessage: { User: t => ({ user: t }), Assistant: t => ({ model: t }) },
    lm: { selectChatModels: async () => [model] },
    WorkspaceEdit,
    commands: deep({ registerCommand: (name, run) => { commands[name] = run; return anything(); } }),
    window: deep({
      withProgress: async (options, work) => work({ report: () => {} }, { isCancellationRequested: false }),
      showInformationMessage: async message => { said.push(message); },
      showInputBox: async options => { asked.push(options.value); const typed = (part.typed || []).shift(); return typed === undefined ? options.value : typed; }, // undefined: the value it offers
      createOutputChannel: () => ({ appendLine: () => {} }),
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
  const edits = [];
  stand.workspace.applyEdit = async edit => { edits.push(edit); text = edit.applied(text); return true; };
  await commands[part.start !== undefined ? 'def-phrase.makeWordForPart' : 'def-phrase.makeWord']({ uri: file, line, problem: 'cannot read this line', ...part });
  return { text, said, file, edits, asked, sent };
}

test('Make a new word for this line: what Copilot writes goes into the file at once, a part that does not read as a comment of its own words', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const start = 'say the area of 3 by 4\n\nresources\n    lib/languages/def\n    lib/console\n';
  const good = '```def\nThe area of W by H.\nExample: area of 3 by 4\n         → 12\n-----------------------\ndef area of W by H\n    W * H\n\nsay area of 3 by 4\n```';
  const made = await wordMade(start, 0, good);
  assert.match(made.text, /def area of W by H\n    W \* H\n/, 'the word, over the program');
  assert.match(made.text, /\nsay area of 3 by 4\n/, 'the line in place of the one that did not read');
  assert.match(made.said[0], /wrote `def area of W by H` for the line, and the compiler reads it/);
  const changed = made.edits[0].changes;
  assert.ok(!changed.some(c => /resources/.test(c.text)), 'only what changed is edited: not the whole file');
  assert.ok(!changed.some(c => /lib\/languages\/def|lib\/console/.test(c.text)), 'the lines kept are not written again');
  assert.match(made.text, /\n    lib\/math\n/, 'the resource the compiler names is added, not the def left out');
  fs.writeFileSync(made.file, made.text);
  execFileSync(compiler, ['problems', made.file], { stdio: 'pipe' }); // it reads

  const small = '```def\nThe area of W by H.\n-------------------\ndef area of w by h\n    w * h\n\nsay area of 3 by 4\n```';
  const capitals = await wordMade(start, 0, small);
  assert.match(capitals.text, /\ndef area of W by H\n    W \* H\n/, 'its places in small letters: written in capitals, as the compiler says');
  assert.match(capitals.said[0], /the compiler reads it/);

  const wrong = '```def\nThe area of W by H.\n-------------------\ndef area of W by H\n    W blended with H\n\nsay area of 3 by 4\n```';
  const left = await wordMade(start, 0, wrong);
  assert.match(left.text, /^The area of W by H\.\ndef area of W by H\n    W blended with H\n-+\n/, 'the def that does not read, a comment of its own words');
  assert.match(left.said[0], /left as a comment of its own words/);
  assert.doesNotMatch(left.said.join('\n'), /does not read$/, 'no dialog to dismiss');
});

test('Make a new word keeps the other ways to say it stacked over one body', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const start = 'say area of 3 by 4\n\nresources\n    lib/languages/def\n    lib/console\n';
  const reply = '```def\nThe area of W by H.\nExample: area of 3 by 4\n         → 12\n-----------------------\ndef area of W by H\ndef the area of W and H\n    W * H\n\nsay area of 3 by 4\n```';
  const made = await wordMade(start, 0, reply);
  assert.match(made.text, /def area of W by H\ndef the area of W and H\n    W \* H\n/, 'both ways over one body');
  assert.match(made.said[0], /wrote `def area of W by H` for the line, and the compiler reads it/);
  fs.writeFileSync(made.file, made.text);
  execFileSync(compiler, ['problems', made.file], { stdio: 'pipe' });
  fs.writeFileSync(made.file, made.text.replace('say area of 3 by 4', 'say the area of 3 and 4'));
  assert.match(execFileSync(compiler, ['run', made.file]).toString(), /12/);
});

test('Make a word for the selection: you say how the part is written and the word\'s line; Copilot writes its body; the rest of the line stays', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const body = '    square root of ((POINT1 x - POINT2 x) squared + (POINT1 y - POINT2 y) squared)';
  const start = [
    'def distance between POINT1 and POINT2', body, '-'.repeat(body.length), '',
    'ask for x1', '----------', '', 'resources', '    lib/languages/def', '    lib/console', '    lib/math', ''].join('\n');
  const at = body.indexOf('POINT1 x'), part = { start: at, end: at + 'POINT1 x'.length, typed: ['x of POINT1'] };
  const reply = '```def\nThe x of the point POINT1.\n--------------------------\ndef x of POINT1\n    POINT1["x"]\n\nresources\n    lib/tables\n```';
  const made = await wordMade(start, 1, reply, { ...part, typed: ['x of POINT1'] });
  assert.deepEqual(made.asked, ['POINT1 x', 'def x of POINT1'], 'asked first: the part, then the word\'s line it makes of what you wrote');
  const request = made.sent[0].at(-1).user;
  assert.match(request, /`def x of POINT1`: `x of POINT1` is written for `POINT1 x`/, 'Copilot is told the selection and what you wrote');
  assert.match(request, /naturally said another way/, 'Copilot is asked for real synonyms');
  assert.doesNotMatch(request, /square root|distance|ask for/, 'not the line, nor the file');
  assert.match(made.text, /\n    lib\/tables\n/, 'its resource');
  assert.match(made.text, /^The x of the point POINT1\.\n-+\ndef x of POINT1\n    POINT1\["x"\]\n/, 'the word, with its comment');
  assert.ok(made.text.includes('\n    square root of ((x of POINT1 - POINT2 x) squared + (POINT1 y - POINT2 y) squared)\n'), 'only the part is written, as you said; the rest of the line, a comment, stays');
  assert.match(made.said[0], /wrote `def x of POINT1` for `POINT1 x`, and the compiler reads the word/);
  fs.writeFileSync(made.file, made.text);
  execFileSync(compiler, ['problems', made.file], { stdio: 'pipe' }); // it reads
  assert.equal(lib.withPart('say a b c', 4, 7, ' f of a '), 'say f of a c');

  // a model that writes a word line of its own, and its comment in the body: the line is yours, its body taken
  const crazy = '```def\ndef POINT1_X distance from POINT1 to POINT2\n    POINT1["x"]\n```';
  const kept = await wordMade(start, 1, crazy, { ...part, typed: ['x of POINT1'] });
  assert.match(kept.text, /^def x of POINT1\n    POINT1\["x"\]\n/, 'the line you said, with the body it wrote');
  assert.doesNotMatch(kept.text, /POINT1_X/);

  // the whole file again, with the word in it: the same
  const whole = '```def\n' + start.replace('    lib/math\n', '    lib/math\n    lib/tables\n').replace('def distance', 'The x of the point POINT1.\n--------------------------\ndef x of POINT1\n    POINT1["x"]\n\ndef distance') + '```';
  const again = await wordMade(start, 1, whole, { ...part, typed: ['x of POINT1'] });
  assert.equal(again.text, made.text, 'the same as from the word alone');
  assert.ok(again.edits[0].changes.every(c => !/ask for x1|def distance between/.test(c.text)), 'the lines kept are not written again');

  // a file with Windows line ends keeps them; nothing typed, nothing asked of Copilot
  const crlf = await wordMade(start.replace(/\n/g, '\r\n'), 1, reply, { ...part, typed: ['x of POINT1'] });
  assert.equal(crlf.text, made.text.replace(/\n/g, '\r\n'));
  const none = await wordMade(start, 1, reply, { ...part, typed: [''] });
  assert.equal(none.text, start);
});

test('a new word\'s line needs a word in small letters', () => {
  assert.equal(lib.wordLineProblem('def x of POINT'), '');
  assert.match(lib.wordLineProblem('def X OF POINT'), /a word in small letters/);
  assert.match(lib.wordLineProblem('x of POINT'), /`def` and its phrase/);
});

test('the phrase of a new word, from the part as you write it with the word: its values are its places', () => {
  assert.equal(lib.phraseOfCall('x of POINT1', 'POINT1 x'), 'x of POINT1');
  assert.equal(lib.phraseOfCall('x of POINT', 'POINT x'), 'x of POINT', 'a word in small letters stays one');
  assert.equal(lib.phraseOfCall('gap between low and high', 'high - low'), 'gap between low and high', 'a name is made a place by you');
  assert.equal(lib.phraseOfCall('twice 3', '3 * 2'), 'twice NUMBER');
  assert.equal(lib.phraseOfCall('greeting for "Ann"', '"Hi " "Ann"'), 'greeting for TEXT');
});

test('a whole file as the answer for a line: only the new word and the lines new to the file', () => {
  const known = ['say area of 3 by 4', 'say 5', '', 'resources', '    lib/console'];
  const word = lib.wordFromReply('```def\nThe area.\n---\ndef area of W by H\n    W * H\n\nsay area of 3 by 4\nsay 5\nsay 6\n\nresources\n    lib/console\n    lib/math\n```', known);
  assert.deepEqual(word.lines, ['say 6']);
  assert.equal(lib.wordFromReply('```def\ndef old one\n    1\n\ndef new one\n    2\n\nsay new one\n```', ['def old one', '    1']).def[0], 'def new one', 'the def the file has not');
});
