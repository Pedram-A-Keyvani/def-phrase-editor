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
    'ask for height', 'ask for weight', '',
    'calculate the BMI',
    'no phrase says this yet: say how it is worked out, as `the BMI is ...`; a new word for it, and its line:',
    '    def the bmi of HEIGHT and WEIGHT',
    '    bmi is the bmi of height and weight',
    '-'.repeat(104), '',
    'the numbers are in SI', 'this says how the values are: it stays a comment', '-'.repeat(48), '', 'resources', '    lib/console']);
});

test('Ctrl+Space on the new word defines it over the program, and writes its line in place of the comment', () => {
  const file = [...lib.planLines(request).lines, ''];
  const at = file.indexOf('    def the bmi of HEIGHT and WEIGHT');
  const made = lib.defineNewWord(file, at);
  assert.equal(made.phrase, 'the bmi of HEIGHT and WEIGHT');
  assert.deepEqual(made.text.split('\n'), [
    'def the bmi of HEIGHT and WEIGHT', '    calculate the BMI from HEIGHT and WEIGHT', '    ' + '-'.repeat(40), '',
    'ask for height', 'ask for weight', '', 'bmi is the bmi of height and weight', '',
    'the numbers are in SI', 'this says how the values are: it stays a comment', '-'.repeat(48), '', 'resources', '    lib/console', '']);
  assert.equal(lib.defineNewWord(file, at + 1), null, 'on the line it writes');
  assert.equal(lib.defineNewWord(['def twice N', '    N * 2'], 0), null, 'a def of the file');
  const body = made.text.split('\n');
  assert.deepEqual(lib.planBlockAt(body, 1).plan, 'calculate the BMI from HEIGHT and WEIGHT', 'its body is a plan');
});

test('a plan in the body of a def is given with the def, and comes back without it', () => {
  const lines = ['def the bmi of HEIGHT and WEIGHT', '    the weight divided by the height squared', '    ---', '', 'say 1'];
  assert.deepEqual(lib.planOfBody(lines, 1, 'the weight divided by the height squared'),
    { text: 'def the bmi of HEIGHT and WEIGHT\n    the weight divided by the height squared', inDef: true, file: 'say 1' }, 'the file without the def');
  assert.deepEqual(lib.planOfBody(lines, 4, 'say 1'), { text: 'say 1', inDef: false, file: lines.join('\n') });
  const output = JSON.stringify({ steps: [
    { step: 'def the bmi of HEIGHT and WEIGHT', depth: 0, found: true, lines: [{ line: 'def the bmi of HEIGHT and WEIGHT', uses: [] }] },
    { step: 'the weight divided by the height squared', depth: 1, found: true, lines: [{ line: 'WEIGHT / HEIGHT squared', uses: ['lib/math'] }] }] });
  assert.deepEqual(lib.planLines(output, true).lines, ['WEIGHT / HEIGHT squared', '', 'resources', '    lib/math']);
});

test('a language model is asked for a new word whole, with the plan\'s remarks, and its comment, example and body are taken', () => {
  const prompt = lib.bodyPrompt({ phrase: 'the bmi of HEIGHT and WEIGHT', step: 'calculate the BMI\n    from HEIGHT and WEIGHT', remarks: ['the numbers are in SI'],
    file: 'p.def', text: '\n\nsay 1', line: 0, index: '    NUMBER squared\n\nresources\n    lib/math\n' });
  assert.match(prompt, /The new word `def the bmi of HEIGHT and WEIGHT`, which does this: calculate the BMI from HEIGHT and WEIGHT\./);
  assert.match(prompt, /Its places, HEIGHT, WEIGHT, are the values it is given/);
  assert.match(prompt, /What the plan says of the values: the numbers are in SI/);
  assert.match(prompt, /<<< HERE >>>\n\nsay 1/);
  const reply = 'Here:\n```def\nThe body mass index, in kg/m², of HEIGHT meters and WEIGHT kilograms.\nExample: the bmi of 1.8 and 70\n         → 21.6\n---\ndef the bmi of HEIGHT and WEIGHT\n    result is WEIGHT / HEIGHT squared\n\n    result rounded to 1 place\n\nresources\n    lib/math\n```';
  const def = lib.defFromReply(reply, 'the bmi of HEIGHT and WEIGHT');
  assert.deepEqual(def, { uses: ['lib/math'],
    comment: ['The body mass index, in kg/m², of HEIGHT meters and WEIGHT kilograms.', 'Example: the bmi of 1.8 and 70', '         → 21.6', '-'.repeat(69)],
    aliases: [], body: ['result is WEIGHT / HEIGHT squared', '', 'result rounded to 1 place'] });
  assert.deepEqual(lib.exampleOf(def.comment), { line: 'the bmi of 1.8 and 70', gives: '21.6' });
  assert.deepEqual(lib.defFromReply('```def\n    WEIGHT / HEIGHT squared\n```', 'x').body, ['WEIGHT / HEIGHT squared'], 'the body alone');
});

test('the def is written with its comment over it, and its example is a program that says it', () => {
  const text = 'def the bmi of HEIGHT and WEIGHT\n    calculate the BMI from HEIGHT and WEIGHT\n    ---\n\nask for height\n\nresources\n    lib/console\n';
  const def = { uses: ['lib/math'], comment: ['The BMI.', 'Example: the bmi of 2 and 80', '         → 20', '---'], body: ['WEIGHT / HEIGHT squared'] };
  const made = lib.withDefinition(text, 0, 1, 3, def);
  assert.deepEqual(made.text.split('\n'), ['The BMI.', 'Example: the bmi of 2 and 80', '         → 20', '---',
    'def the bmi of HEIGHT and WEIGHT', '    WEIGHT / HEIGHT squared', '', 'ask for height', '', 'resources', '    lib/console', '    lib/math', '']);
  assert.equal(made.header, 4);
  assert.equal(lib.exampleProgram(made.text, made.header, 'the bmi of 2 and 80', { line: 'say "Hello"', uses: ['lib/console'] }),
    'def the bmi of HEIGHT and WEIGHT\n    WEIGHT / HEIGHT squared\n\nsay the bmi of 2 and 80\n\nresources\n    lib/console\n    lib/math\n');
  assert.ok(lib.sameValue('21.604938271604937', '21.6'));
  assert.ok(!lib.sameValue('21.7', '21.6'));
  assert.ok(lib.sameValue('healthy', '"healthy"'));
  assert.deepEqual(lib.remarksOf(['the numbers are in SI', 'this says how the values are: it stays a comment', '---', '', 'say 1']), ['the numbers are in SI']);
});

test('the steps a written plan left unsaid are found, from the last up, but not those with a new word', () => {
  const lines = ['def the bmi of HEIGHT and WEIGHT', '    BMI is "good" if WEIGHT / hight is bigger than 25 otherwise "bad"', '    no phrase says this yet', '    ' + '-'.repeat(60), '',
    'calculate the BMI', 'no phrase says this yet; a new word for it, and its line:', '    def the bmi of HEIGHT and WEIGHT', '    bmi is the bmi of height and weight', '-'.repeat(40), '',
    'say it loud', 'no phrase says this yet', '---', ''];
  assert.deepEqual(lib.unsaidSteps(lines), [
    { from: 11, to: 14, indent: '', step: 'say it loud' },
    { from: 1, to: 4, indent: '    ', step: 'BMI is "good" if WEIGHT / hight is bigger than 25 otherwise "bad"' }]);
});

test('a phrase\'s fixed words are underlined as one line, the spaces between them included', () => {
  assert.deepEqual(lib.joinedSpans([[4, 7], [0, 3]], 'ask for height'), [[0, 7]]);
  assert.deepEqual(lib.joinedSpans([[0, 3], [6, 17]], 'say a joined with b'), [[0, 3], [6, 17]], 'a place between them');
});

test('another way to say a word is a stacked def line over the same body', () => {
  const prompt = lib.bodyPrompt({ phrase: 'biggest of NUMBERS', step: 'the biggest of NUMBERS', file: 'a.def', text: 'say 1', line: 2, index: '' });
  assert.match(prompt, /naturally said another way/, 'the model is asked for real synonyms');
  assert.match(prompt, /another `def` line directly under the first/);
  const reply = '```def\nThe biggest number in a list.\n---\ndef biggest of NUMBERS\ndef largest of NUMBERS\ndef max of NUMBERS\n    first of NUMBERS\n\nresources\n    lib/lists\n```';
  const def = lib.defFromReply(reply, 'biggest of NUMBERS');
  assert.deepEqual(def, { uses: ['lib/lists'], comment: ['The biggest number in a list.', '-'.repeat('The biggest number in a list.'.length)],
    aliases: ['def largest of NUMBERS', 'def max of NUMBERS'], body: ['first of NUMBERS'] });
  const text = 'def biggest of NUMBERS\n    plan\n\nresources\n    lib/console\n';
  const made = lib.withDefinition(text, 0, 1, 2, def);
  assert.match(made.text, /\n    lib\/lists\n/);
  assert.match(made.text, /The biggest number in a list\.\n-{29}\ndef biggest of NUMBERS\ndef largest of NUMBERS\ndef max of NUMBERS\n    first of NUMBERS\n/);
  assert.equal(made.header, made.text.split('\n').indexOf('def biggest of NUMBERS'));
});
