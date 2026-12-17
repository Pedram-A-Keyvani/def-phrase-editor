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

const compiler = path.join(__dirname, '..', '..', 'def-phrase', 'def-phrase');
const library = path.join(__dirname, '..', '..', 'def-phrase-lib');
const ready = fs.existsSync(compiler) && fs.existsSync(library);

const request = 'take two points from user and show him the distance between them';
const answer = ['```def', 'The distance between two points.', '================================', '',
  'use lib/languages/def', 'use lib/console', 'use lib/math', 'use lib/forms', 'use lib/joined', '',
  '# The square of how far B is from A.', '# Example: difference squared of 1 and 4', '#          → 9', '---',
  'def difference squared of A and B', '    (B - A) squared', '',
  'The distance from the point X1, Y1 to the point X2, Y2, in the units of the points.', 'Example: distance from 0 0 to 3 4', '         → 5', '---',
  'def distance from X1 Y1 to X2 Y2', '    square root of (difference squared of X1 and X2 + difference squared of Y1 and Y2)', '',
  'ask for x1', 'ask for y1', 'ask for x2', 'ask for y2',
  'distance is distance from x1 y1 to x2 y2', 'say "The distance is: " distance', '```'].join('\n');
// what GPT-4o mini answered first: a word whose places are not in capitals, and C, JavaScript and Python in it
const first = ['```def', 'use lib/languages/def', 'use lib/console', 'use lib/math', '',
  '# distance between two points', '# Example: distance between (1, 2) and (4, 6)', '#          → 5.0', '-----------------------------------',
  'def distance between Point1 and Point2', '    sqrt is (Point2.x - Point1.x) squared + (Point2.y - Point1.y) squared', '    sqrt(sqrt)', '',
  '# point structure', '-----------------------------------', 'def point with x and y', '    {x: x, y: y}', '',
  'ask for x1', 'ask for y1', 'ask for x2', 'ask for y2', 'Point1 is point with x1 and y1', 'Point2 is point with x2 and y2',
  'distance is distance between Point1 and Point2', 'say "The distance between the points is: " distance', '```'].join('\n');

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
  assert.deepEqual(lib.requestsOf('x\n\nRequest: say hi\n\n```def\nuse lib/console\nsay "hi"\n```\n'), [{ request: 'say hi', program: 'use lib/console\nsay "hi"\n' }]);
});

test('in a def\'s body, a new word it needs goes over the def', () => {
  const steps = lib.requestSteps(lib.requestFromReply('```def\nGives N doubled.\n---\ndef twice N\n    N * 2\n\ntwice WEIGHT\n```'), 'the body of def heavy WEIGHT', true);
  const text = 'use lib/languages/def\n\ndef heavy WEIGHT\n    twice the weight\n    ---\n\nsay heavy 2\n';
  const made = lib.withSteps(text, 3, 5, lib.asChecked(steps), '    ');
  assert.equal(made.text, 'use lib/languages/def\n\nGives N doubled.\n----------------\ndef twice N\n    N * 2\n\ndef heavy WEIGHT\n    twice WEIGHT\n\nsay heavy 2\n');
});
// what GPT-4o mini answered later: comments written with `#`, words of other languages, and the compiler's
// advice for names taken as words to set
const later = ['```def', 'Calculates the distance between two points.', '===========================================', '',
  'use lib/languages/def', 'use lib/console', 'use lib/math', '',
  '# sqrt', '# sqrt is the square root of', '# Example: sqrt of 25', '#          → 5.0', '# ---------------------------------',
  'set sqrt is the square root of', '',
  '# Gives', '# Gives is a phrase for describing output.', '# Example: Gives the result', '#          → result', '# ---------------------------------',
  'set Gives is a phrase for describing output', '',
  '# point structure', '# x is the x coordinate of a point.', '# y is the y coordinate of a point.', '# ---------------------------------',
  'set x is the x coordinate of a point', 'set y is the y coordinate of a point', 'def point with X and Y', '    {x: X, y: Y}', '',
  '# distance between two points', '# ---------------------------------',
  'def distance between point1 and point2', '    sqrt((point2.x - point1.x) squared + (point2.y - point1.y) squared)', '',
  'ask for X1', 'ask for Y1', 'ask for X2', 'ask for Y2', 'point1 is point with X1 and Y1', 'point2 is point with X2 and Y2',
  'distance is distance between point1 and point2', 'say "The distance between the points is " distance', '```'].join('\n');

// The plan panel of a.def, with REPLIES as what the model answers in turn: what was sent, posted and written
async function asked(replies) {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-request-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `start a.def\nneeds github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = path.join(app, 'a.def');
  let text = `use lib/languages/def\nuse lib/console\n\n${request}\n${'-'.repeat(request.length)}\n`;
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
    WorkspaceEdit: class { replace(at, range, made) { this.text = made; } },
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
      applyEdit: async edit => { text = edit.text; return true; },
    }),
  });
  const original = Module.prototype.require;
  Module.prototype.require = function (name) { return name === 'vscode' ? stand : original.apply(this, arguments); };
  delete require.cache[require.resolve('../extension')];
  const extension = require('../extension');
  Module.prototype.require = original;
  extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '0' } } });

  await commands['def-phrase.writeFromPlan']({ uri: file, from: 3, to: 5, copilot: true });
  await receive({ suggest: request });
  return { sent, posted, logged, file, receive, text: () => text, write: made => { text = made; } };
}

test('Write this plan with Copilot: one conversation after the language page; the compiler and the examples check it; the words are left to describe', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const wrong = answer.replace('Example: distance from 0 0 to 3 4\n         → 5', 'Example: distance from 0 0 to 3 4\n         → 7');
  const { sent, posted, logged, file, receive, text: written } = await asked([first, wrong, answer]);
  const { steps } = posted.pop();
  assert.equal(sent.length, 3, 'what does not read is said back, and an example that gives another value');
  assert.match(sent[0][0].user, /^# The kernel\n[\s\S]*\n# Writing def-phrase\n[\s\S]*\n# Phrases\n/, 'the kernel\'s page, the language\'s and the phrases come first');
  assert.equal(sent[2][0].user, sent[0][0].user, 'the same page, read once');
  const shown = lib.requestsOf(sent[0][0].user);
  assert.equal(shown.length, 2, 'the page answers two requests');
  assert.deepEqual(sent[0].slice(1, 5), [{ user: `# Write\n${shown[0].request}` }, { model: '```def\n' + shown[0].program + '```' }, { user: `# Write\n${shown[1].request}` }, { model: '```def\n' + shown[1].program + '```' }], 'asked and answered, before this request');
  assert.match(sent[0].at(-1).user, /# Write\ntake two points from user[\s\S]*every line a phrase from the page\. Comments have no `#`\. A line no phrase says[^$]*No explanation\.$/, 'what an answer is, last');
  assert.equal(sent[1].at(-2).model, first, 'the conversation goes on');
  const told = sent[1].at(-1).user;
  assert.match(told, /^The compiler said, for each part that does not read:\n/);
  assert.match(told, /- `def distance between Point1 and Point2`: Point2 is a word of the phrase [^\n]*\(`POINT2` for Point2\)\n/);
  assert.match(told, /- `def point with x and y`: x is a word of the phrase [^\n]*\(`X` for x\)\n/);
  assert.doesNotMatch(told, /point is not set/, 'not what a part set aside leaves unset');
  assert.match(sent[2].at(-1).user, /The compiler said: the example `distance from 0 0 to 3 4` gives 5, not 7/);
  assert.deepEqual(steps.map(s => s.step), ['a new word: difference squared of A and B', 'a new word: distance from X1 Y1 to X2 Y2', 'the program']);

  await receive({ check: steps, comments: false });
  assert.deepEqual(posted.pop(), { statuses: [null, null, null], note: '' }, 'the program reads with the bodies the model wrote');

  const taken = steps.map((s, i) => (i === 0 ? { ...s, text: s.whole } : s));
  await receive({ insert: taken, comments: false });
  const text = written();
  assert.equal(text, ['use lib/languages/def', 'use lib/console', 'use lib/math', 'use lib/forms', 'use lib/joined', '',
    ...steps[0].whole.split('\n'), '',
    'def distance from X1 Y1 to X2 Y2', '    describe how you want to work out the distance from X1 Y1 to X2 Y2', '    ------------------------------------------------------------------', '',
    'ask for x1', 'ask for y1', 'ask for x2', 'ask for y2', 'distance is distance from x1 y1 to x2 y2', 'say "The distance is: " distance', ''].join('\n'));
  fs.writeFileSync(file, text);
  assert.throws(() => execFileSync(compiler, ['problems', file], { stdio: 'pipe' }), error => /has only a comment under it/.test(`${error.stdout}${error.stderr}`), 'until its body is described, the compiler says so');
  fs.writeFileSync(file, text.replace(/ {4}describe how.*\n {4}-+\n/, '    square root of ((X2 - X1) squared + (Y2 - Y1) squared)\n'));
  assert.equal(execFileSync(compiler, ['run', file], { input: '0\n0\n3\n4\n' }).toString().trim(), 'x1?    y1?    x2?    y2? The distance is: 5');
  assert.deepEqual(logged.filter(line => /plan panel|language model/.test(line)), [], 'nothing failed');
});

test('what does not read is said once for all the parts it is said of, as the language means it', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, async () => {
  const { sent, posted } = await asked([later, later, later]);
  const told = sent[1].at(-1).user;
  assert.match(told, /^The compiler said, for each part that does not read:\n- `# sqrt`, `# sqrt is the square root of`, `# Example: sqrt of 25` and \d+ more like them: a comment is plain lines with --- under them, or === under what the file is: take the `#` off each line, the `---` line too\n/);
  assert.match(told, /- `def point with X and Y`: no value here is written `\{x: \.\.\.\}`: a table of parts is made by a word of its own/);
  assert.match(told, /: no word here is written `sqrt\(\.\.\.\)`: a word is a phrase of the listed words/);
  assert.match(told, /- `set sqrt is the square root of` and `set Gives is a phrase for describing output`: no word here starts with `set`: a line is a phrase of the listed words, or `NAME is VALUE`\n/);
  assert.doesNotMatch(told, /`(sqrt|Example|Gives|→|set) is \.\.\.`/, 'never told to set what is not a name');
  assert.match(posted.pop().error, /did not write def-phrase that reads, in three tries/);
});
