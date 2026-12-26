const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const lib = require('../lib');

const reply = [
  'Here is a word:', '```def',
  'The verdict on a BMI of WEIGHT over HEIGHT: "good" above 25, else "bad".', '---',
  'def the verdict of WEIGHT and HEIGHT', '    "good" if WEIGHT / HEIGHT > 25 otherwise "bad"', '',
  'BMI is the verdict of weight and hight', '', 'resources', '    lib/forms', '    lib/math', '    lib/comparison', '```',
].join('\n');

test('a model\'s new word is read as its uses, comment, def and the lines that use it', () => {
  assert.deepEqual(lib.wordFromReply(reply), {
    uses: ['lib/forms', 'lib/math', 'lib/comparison'],
    comment: ['The verdict on a BMI of WEIGHT over HEIGHT: "good" above 25, else "bad".', '-'.repeat(72)],
    def: ['def the verdict of WEIGHT and HEIGHT', '    "good" if WEIGHT / HEIGHT > 25 otherwise "bad"'],
    lines: ['BMI is the verdict of weight and hight'],
  });
  assert.equal(lib.wordFromReply('```def\nsay 1\n```'), null, 'no def');
  assert.equal(lib.wordFromReply('```def\ndef twice N\n    N * 2\n```'), null, 'no line that uses it');
});

test('the word goes over the program, with its uses, and the line takes its place', () => {
  const file = 'ask for weight\nask for hight\nBMI is "good" if weight / hight is bigger than 25 otherwise is "bad"\nsay BMI\n\nresources\n    lib/languages/def\n    lib/console\n';
  const made = lib.withWord(file, 2, 3, lib.wordFromReply(reply));
  assert.equal(made.phrase, 'the verdict of WEIGHT and HEIGHT');
  assert.deepEqual(made.text.split('\n'), [
    'The verdict on a BMI of WEIGHT over HEIGHT: "good" above 25, else "bad".', '-'.repeat(72),
    'def the verdict of WEIGHT and HEIGHT', '    "good" if WEIGHT / HEIGHT > 25 otherwise "bad"', '',
    'ask for weight', 'ask for hight', 'BMI is the verdict of weight and hight', 'say BMI', '', 'resources', '    lib/languages/def', '    lib/console', '    lib/forms', '    lib/math', '    lib/comparison', '']);
  const prompt = lib.wordPrompt({ written: 'BMI is "good" if x', problem: 'if is not set', file: 'a.def', text: 'say 1\n', line: 1, index: '' });
  assert.match(prompt, /A new word for what these lines say/);
  assert.match(prompt, /The compiler said of them: if is not set/);
  assert.match(prompt, /Answer as said under # Write/);
  assert.doesNotMatch(prompt, /Answer with only the lines/);
});

const compiler = path.join(__dirname, '..', '..', 'def-phrase', require('../lib').COMPILER);
const library = path.join(__dirname, '..', '..', 'def-phrase-lib');
const ready = fs.existsSync(compiler) && fs.existsSync(library);

test('the word it makes reads and runs', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, () => {
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-word-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `needs github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  const file = 'ask for weight\nask for hight\nBMI is "good" if weight / hight is bigger than 25 otherwise is "bad"\nsay BMI\n\nresources\n    lib/languages/def\n    lib/console\n';
  fs.writeFileSync(path.join(app, 'a.def'), lib.withWord(file, 2, 3, lib.wordFromReply(reply)).text);
  assert.match(execFileSync(compiler, ['run', path.join(app, 'a.def')], { input: '80\n2\n' }).toString(), /good/);
});

test('a comment the model writes with marks over it, or apart from it, is written as def-phrase writes one', () => {
  const over = lib.wordFromReply('```def\n---\nAsks for the height, in meters.\n---\ndef the height in SI\n    ask for height\n\nheight is the height in SI\n\nresources\n    lib/console\n```');
  assert.deepEqual(over.comment, ['Asks for the height, in meters.', '-'.repeat(31)]);
  const apart = lib.wordFromReply('```def\nAsks for the height, in meters.\n\n---\ndef the height in SI\n    ---\n    ask for height\n\nheight is the height in SI\n```');
  assert.deepEqual(apart.comment, ['Asks for the height, in meters.', '-'.repeat(31)]);
  assert.deepEqual(apart.def, ['def the height in SI', '    ask for height'], 'marks under nothing in the body are left out');
  assert.deepEqual(lib.tidyComment(['---']), [], 'marks alone are no comment');
  assert.deepEqual(lib.defFromReply('```def\n---\nThe BMI.\n---\ndef b\n    1\n```', 'b').comment, ['The BMI.', '--------']);
});

test('a word may be said another way: stacked def lines share its body', () => {
  const stacked = lib.wordFromReply('```def\nThe biggest number.\n---\ndef biggest of NUMBERS\ndef largest of NUMBERS\n    first of NUMBERS\n\nsay biggest of numbers\n\nresources\n    lib/console\n```');
  assert.deepEqual(stacked.def, ['def biggest of NUMBERS', 'def largest of NUMBERS', '    first of NUMBERS']);
  assert.deepEqual(stacked.lines, ['say biggest of numbers']);
  const prompt = lib.wordPrompt({ written: 'say biggest of numbers', problem: '', file: 'a.def', text: 'say 1\n', line: 1, index: '' });
  assert.match(prompt, /naturally said another way/);
  assert.match(prompt, /each other way as another `def` line directly under the first/);
  const partPrompt = lib.partBodyPrompt({ phrase: 'biggest of NUMBERS', part: 'biggest of numbers', call: 'biggest of NUMBERS' });
  assert.match(partPrompt, /naturally said another way/);
});
