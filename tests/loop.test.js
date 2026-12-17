const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const lib = require('../lib');

const reply = ['```def', 'use lib/console', 'use lib/math', 'use lib/forms', '',
  'The body mass index of HEIGHT meters and WEIGHT kilograms.', '---',
  'def the bmi of HEIGHT and WEIGHT', '    WEIGHT / HEIGHT squared', '',
  'ask for height', 'ask for weight', 'bmi is the bmi of height and weight', '',
  'say whether the bmi is healthy, under 25', '---', '```'].join('\n');

test('a model\'s plan is its parts: code it is sure of, and plans left to write in turn', () => {
  const steps = lib.copilotSteps(reply);
  assert.deepEqual(steps.map(s => [s.step, s.found, !!s.suggestion]), [
    ['The body mass index of HEIGHT meters and WEIGHT kilograms.', true, false],
    ['ask for height', true, false],
    ['say whether the bmi is healthy, under 25', false, true]]);
  assert.deepEqual(steps[0].uses, ['use lib/console', 'use lib/math', 'use lib/forms']);
  assert.equal(lib.copilotSteps('```def\n```'), null);
  const prompt = lib.stepsPrompt({ request: 'the bmi of a person', file: 'a.def', text: '\n', line: 0, index: '' });
  assert.match(prompt, /Leave each part you are not sure of/);
  assert.match(prompt, /# Write\nthe bmi of a person/);
});

const compiler = path.join(__dirname, '..', '..', 'def-phrase', 'def-phrase');
const library = path.join(__dirname, '..', '..', 'def-phrase-lib');
const ready = fs.existsSync(compiler) && fs.existsSync(library);

test('its parts go in place of the plan, and a part left is a plan Ctrl+Space writes in turn', { skip: !ready && 'no def-phrase and def-phrase-lib beside this folder' }, () => {
  const file = 'use lib/languages/def\nuse lib/console\n\nthe bmi of a person, from the height and weight they give\n---\n';
  const block = lib.planBlockAt(file.split('\n'), 3);
  const draft = lib.planDraft(lib.copilotSteps(reply));
  const made = lib.withLines(file, block.from, block.to, draft.lines, block.indent, draft.uses).text;
  const lines = made.split('\n');
  const left = lib.planBlockAt(lines, lines.indexOf('say whether the bmi is healthy, under 25'));
  assert.equal(left.plan, 'say whether the bmi is healthy, under 25', 'the part left is a plan of its own');
  const app = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-loop-'));
  fs.writeFileSync(path.join(app, 'package.txt'), `needs github.com/Pedram-A-Keyvani/def-phrase-lib v0.8.0 as lib\nreplace github.com/Pedram-A-Keyvani/def-phrase-lib => ${library}\n`);
  fs.writeFileSync(path.join(app, 'a.def'), made);
  assert.equal(execFileSync(compiler, ['problems', path.join(app, 'a.def')]).toString(), '', 'it reads');
});
