const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const lib = require('../lib');

// what `def-phrase plan --json` gives for a request said as one says it
const request = fs.readFileSync(path.join(__dirname, 'plan-request.json'), 'utf8');

test('a plan of a request: inputs asked for, a new word for what no phrase says, a remark kept', () => {
  const drafted = lib.planLines(request);
  assert.deepEqual(drafted.lines, [
    'use lib/console', 'ask for height', 'ask for weight', '',
    'calculate the BMI',
    'no phrase says this yet: say how it is worked out, as `the BMI is ...`; a new word for it, and its line:',
    '    def the bmi of HEIGHT and WEIGHT',
    '    bmi is the bmi of height and weight',
    '-'.repeat(104), '',
    'the numbers are in SI', 'this says how the values are: it stays a comment', '-'.repeat(48)]);
});

test('Ctrl+Space on the new word defines it over the program, and writes its line in place of the comment', () => {
  const file = ['use lib/languages/def', 'use lib/console', '', ...lib.planLines(request).lines.slice(1), ''];
  const at = file.indexOf('    def the bmi of HEIGHT and WEIGHT');
  const made = lib.defineNewWord(file, at);
  assert.equal(made.phrase, 'the bmi of HEIGHT and WEIGHT');
  assert.deepEqual(made.text.split('\n'), ['use lib/languages/def', 'use lib/console', '',
    'def the bmi of HEIGHT and WEIGHT', '    calculate the BMI from HEIGHT and WEIGHT', '    ' + '-'.repeat(40), '',
    'ask for height', 'ask for weight', '', 'bmi is the bmi of height and weight', '',
    'the numbers are in SI', 'this says how the values are: it stays a comment', '-'.repeat(48), '']);
  assert.equal(lib.defineNewWord(file, at + 1), null, 'on the line it writes');
  assert.equal(lib.defineNewWord(['def twice N', '    N * 2'], 0), null, 'a def of the file');
  const body = made.text.split('\n');
  assert.deepEqual(lib.planBlockAt(body, 4).plan, 'calculate the BMI from HEIGHT and WEIGHT', 'its body is a plan');
});

test('a plan in the body of a def is given with the def, and comes back without it', () => {
  const lines = ['def the bmi of HEIGHT and WEIGHT', '    the weight divided by the height squared', '    ---', '', 'say 1'];
  assert.deepEqual(lib.planOfBody(lines, 1, 'the weight divided by the height squared'),
    { text: 'def the bmi of HEIGHT and WEIGHT\n    the weight divided by the height squared', inDef: true, file: 'say 1' }, 'the file without the def');
  assert.deepEqual(lib.planOfBody(lines, 4, 'say 1'), { text: 'say 1', inDef: false, file: lines.join('\n') });
  const output = JSON.stringify({ steps: [
    { step: 'def the bmi of HEIGHT and WEIGHT', depth: 0, found: true, lines: [{ line: 'def the bmi of HEIGHT and WEIGHT', uses: [] }] },
    { step: 'the weight divided by the height squared', depth: 1, found: true, lines: [{ line: 'WEIGHT / HEIGHT squared', uses: ['use lib/math'] }] }] });
  assert.deepEqual(lib.planLines(output, true).lines, ['use lib/math', 'WEIGHT / HEIGHT squared']);
});
