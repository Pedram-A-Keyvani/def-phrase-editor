const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const lib = require('../lib');
const { DECLARED, indexText } = require('./declared.js');
const help = require('../help');
const { FACTS } = help;
const { kernel } = require('./beside');

const text = `// a library

// the questions
machine A SIGN B
        for each SIGN in [>=, >]
    given int, int gives bool
        return A SIGN B && dl_ok("x");
shared c
    /* whether it is fine */
    static bool dl_ok(const char *s) {
        return s != 0;
    }
statement shout
    words shout A0
    hook define
        push(&self->word->literal, "x");`;
const index = indexText('/nowhere/a.def', text);
// flags as a library declares them, each with what it does above it
const flags = indexText('/nowhere/flags.def', [
  ['for each NAMES in ITEMS', 'makes one word for each item.'],
  ['NAME is VALUE when left out', 'a line may leave the place out.'],
  ['c calls it NAME', 'C calls the word by NAME.'],
  ['NAMES is taken as written', 'the value of a place is the name written there.'],
  ['NAME is set', 'a place is the name of a variable.'],
  ['NAMES is under it', 'the lines indented under it.'],
].map(([name, said]) => `${said}\n${'-'.repeat(said.length)}\nstatement ${name}\n    hook define WORD\n        WORD is WORD\n`).join('\n') + '\nstatement shared NAME\n\nstatement always\n    words NAME is always VALUE\n');
const at = (line, word, from = 0) => help.explainAt(index, line, index.lines[line].indexOf(word, from), [index, flags]);

test('the lines under shared c are C', () => {
  assert.ok(index.bodyLines.has(9));
  assert.deepStrictEqual(at(10, 'return'), { c: true });
});
test('the parts of a definition line', () => {
  assert.match(at(4, 'for').markdown, /\*\*for each NAMES in ITEMS\*\* \(flag\): makes one word for each item\.\n\nHere it makes `A >= B`, `A > B`\./);
  assert.deepStrictEqual(at(4, 'for').target, { file: '/nowhere/flags.def', line: flags.lines.indexOf('statement for each NAMES in ITEMS') });
  assert.match(at(3, 'A SIGN').markdown, /argument/);
  assert.match(at(3, 'SIGN B').markdown, /`>=`, `>`/);
});
test('names in C', () => {
  assert.match(at(6, 'A ').markdown, /argument of `A SIGN B`, here a `int`/);
  assert.match(at(6, 'dl_ok').markdown, /static bool dl_ok[\s\S]*whether it is fine/);
});
test('entry lines', () => {
  assert.match(at(13, 'words').markdown, /how this entry is written after its name/);
  for (const part of ['hook', 'define']) {
    const found = help.explainAt(index, 14, index.lines[14].search(new RegExp('\\b' + part + '\\b')), [index]);
    assert.deepStrictEqual(found.solid, [[4, 8], [9, 15]]);
    assert.deepStrictEqual(found.dotted, []);
  }
  assert.match(at(14, 'hook').markdown, /hook define\*\*:[\s\S]*The C below runs while compiling/);
  assert.match(at(14, 'define').markdown, /when a word is made/);
});
test('a hook in def-phrase, and the facts it sets', () => {
  const i = indexText('/nowhere/e.def', 'statement for\n    words for NAMES in ITEMS\n    hook define WORD\n        WORD["one for each"] is "NAMES in ITEMS"\n        WORD["color"] is 2\nstatement shared c\n    hook line LINE\n        LINE["shared c"] is true');
  const on = (line, word) => help.explainAt(i, line, i.lines[line].indexOf(word), [i]);
  assert.ok(!i.bodyLines.has(3));
  assert.match(on(2, 'hook').markdown, /hook define WORD\*\*:[\s\S]*def-phrase below sets facts/);
  assert.match(on(2, 'WORD').markdown, /the word being made/);
  assert.deepStrictEqual(on(2, 'WORD').dotted, [[16, 20]]);
  assert.match(on(3, 'one for').markdown, /\*\*one for each\*\*: a fact of the library's own/);
  assert.match(on(3, 'NAMES').markdown, /what `NAMES` took in `words for NAMES in ITEMS`/);
  assert.match(on(4, 'color').markdown, /a fact of the library's own/);
  assert.match(on(6, 'LINE').markdown, /the line of this statement/);
  assert.match(on(7, 'shared').markdown, /C that every word of the library shares/);
  assert.match(on(1, 'NAMES').markdown, /takes the words written in its place/);
});
test('a call is not a declaration', () => {
  const i = indexText('/nowhere/b.def', 'machine f A\n    given int gives int\n        return dl_two(A);\nshared c\n    static int dl_two(int a) { return a; }');
  assert.match(help.explainAt(i, 2, i.lines[2].indexOf('dl_two'), [i]).markdown, /static int dl_two/);
});

test('every line that is a pattern underlines its words solid and what fills them dotted', () => {
  const shows = (line, column) => {
    const i = indexText('/nowhere/c.def', line);
    const found = help.shapeAt(i, i.lines.length - 1, column === undefined ? i.lines[i.lines.length - 1].search(/\S/) : column, [i, flags]);
    const texts = spans => spans.map(([a, b]) => i.lines[i.lines.length - 1].slice(a, b));
    return found && [texts(found.solid), texts(found.dotted)];
  };
  assert.deepStrictEqual(shows('resources\n    a_var as a_shared from a'), [['as', 'from'], ['a_var', 'a_shared', 'a']]);
  assert.deepStrictEqual(shows('resources\n    kernel as self'), [['kernel', 'as'], ['self']]);
  assert.deepStrictEqual(shows('shared total is 0'), [['shared'], ['total']]);
  assert.deepStrictEqual(shows('buy-in is always 100', 8), [['is', 'always'], ['buy-in', '100']]);
  assert.deepStrictEqual(shows('resources\n    buy-in from limits'), [['from'], ['buy-in', 'limits']]);
  assert.deepStrictEqual(shows('statement for\n    words for A0 in A1'), [['words'], ['for A0 in A1']]);
  for (const part of ['for', 'A0', 'in', 'A1']) {
    assert.deepStrictEqual(shows('statement for\n    words for A0 in A1', '    words for A0 in A1'.indexOf(part)), [['for', 'in'], ['A0', 'A1']]);
  }
  assert.deepStrictEqual(shows('machine f A\n    given int, text gives int or float'), [['given', 'gives', 'or'], ['int', 'text', 'int', 'float']]);
  const told = (said, word) => { // a flag, over a body
    const i = lib.indexText('/nowhere/c.def', `machine A SIGN B\n        ${said}\n    given int`, lib.languageNames([DECLARED, flags.lines.join('\n')]));
    const found = help.shapeAt(i, 1, i.lines[1].indexOf(word), [i, flags]);
    return [found.solid, found.dotted].map(spans => spans.map(([a, b]) => i.lines[1].slice(a, b)));
  };
  assert.deepStrictEqual(shows('machine A SIGN B', 8), [[], ['A', 'SIGN', 'B']]);
  assert.deepStrictEqual(told('for each SIGN in [+, -]', 'for'), [['for each', 'in'], ['SIGN', '[+, -]']]);
  assert.deepStrictEqual(told('B is 0 when left out', 'when'), [['is', 'when left out'], ['B', '0']]);
  assert.deepStrictEqual(told('c calls it dl_letters', 'c calls'), [['c calls it'], ['dl_letters']]);
  assert.deepStrictEqual(told('X is taken as written', 'taken'), [['is taken as written'], ['X']]);
  assert.deepStrictEqual(told('B is set', 'is set'), [['is set'], ['B']]);
});

test('how the compiler reads a line is shown as it says', () => {
  const reading = lib.parseReading('1\t0-3\t4-9\tsay VALUE\n1\t6-7\t4-5,8-9\tA + B\n1\t=\tsay 2 + 3\tsay (2 + 3)\n');
  const found = lib.readingAt(reading, 0, '    say 2 + 3', 10);
  assert.deepStrictEqual([found.solid, found.dotted], [[[10, 11]], [[8, 9], [12, 13]]]);
  assert.deepStrictEqual([found.grouped, found.phrase], ['say (2 + 3)', 'A + B']);
  assert.strictEqual(lib.readingAt(reading, 0, 'changed since', 3), null);
});

test('a definition where it is used shows the phrase found, not its header', () => {
  const i = indexText('/nowhere/d.def', 'machine A SIGN B\n        for each SIGN CHECK in [+ add, - sub]\n    given int, int gives int');
  assert.deepStrictEqual(help.cardOf(i, 0, 'A0 - A1'), { title: 'A - B' });
  assert.deepStrictEqual(help.cardOf(i, 0, 'A0 + A1'), { title: 'A + B' });
});

test('a flag the editor does not know is read from its library, words and hover', () => {
  const own = indexText('/nowhere/shouted.def', 'The flag `NAMES is shouted`.\n============================\n\nthe places are said loudly.\n---------------------------\nstatement NAMES is shouted\n    hook define WORD\n        WORD is WORD');
  const i = lib.indexText('/nowhere/s.def', 'def greet FIRST and LAST\n        FIRST LAST is shouted\n    FIRST', lib.languageNames([own.lines.join('\n')]));
  const line = i.lines[1];
  const shape = help.shapeAt(i, 1, line.indexOf('shouted'), [i, own]);
  assert.deepStrictEqual([shape.solid, shape.dotted].map(spans => spans.map(([a, b]) => line.slice(a, b))), [['is shouted'], ['FIRST LAST']]);
  const said = help.explainAt(i, 1, line.indexOf('is shouted'), [i, own]);
  assert.strictEqual(said.markdown, '**NAMES is shouted** (flag): the places are said loudly.');
  assert.deepStrictEqual(said.target, { file: '/nowhere/shouted.def', line: 5 });
  assert.strictEqual(help.explainAt(i, 1, line.indexOf('is shouted'), [i]), null);
});

test('a flag says what the library says it does', () => {
  const i = lib.indexText('/nowhere/t.def', 'def COUNT hundred REST\n        REST is 0 when left out\n    COUNT * 100 + REST', lib.languageNames([DECLARED, flags.lines.join('\n')]));
  const on = help.explainAt(i, 1, i.lines[1].indexOf('when'), [i, flags]);
  assert.match(on.markdown, /\*\*NAME is VALUE when left out\*\* \(flag\): a line may leave the place out\./);
});

test('a C name says how C calls this machine word, also where C calls it', () => {
  const i = indexText('/nowhere/named.def', 'machine number of letters in TEXT\n        c calls it dl_letters\n    given text, gives int\n        return 0;\n\nmachine length of TEXT\n    given text, gives int\n        return dl_letters(TEXT, where);');
  const on = word => help.explainAt(i, 1, i.lines[1].indexOf(word), [i, flags]);
  assert.match(on('c calls').markdown, /\*\*c calls it NAME\*\* \(flag\): C calls the word by NAME\./);
  assert.match(on('dl_letters').markdown, /C calls `number of letters in TEXT` as `dl_letters\(TEXT, where\)`/);
  const called = help.explainAt(i, 7, i.lines[7].indexOf('dl_letters'), [i]);
  assert.match(called.markdown, /dl_letters\(TEXT, where\)/);
  assert.deepStrictEqual(called.target, { file: '/nowhere/named.def', line: 0 });
});

test('an indented place is the lines below, not a word of the line', () => {
  const i = indexText('/nowhere/f.def', 'loops\n---\nmachine repeat COUNT times BODY\n        BODY is under it\n    given int\n        for (int64_t i = 0; i < COUNT; i++) BODY\n\nchoices\n---\nmachine if QUESTION THEN otherwise ELSE\n        THEN is under it\n        ELSE is under it\n        QUESTION decides\n    given bool\n        if (QUESTION) THEN else ELSE');
  const [loop] = lib.findDefinitions('repeat 3 times', 2, [i]);
  assert.strictEqual(loop.line, 2);
  assert.strictEqual(loop.pattern, 'repeat A0 times');
  const [choice] = lib.findDefinitions('if x > 2', 1, [i]);
  assert.strictEqual(choice.line, 9);
  assert.strictEqual(lib.descriptionOf(i, choice.line), 'choices');
});

test('a word of a line of its language says what the comment over the language says', () => {
  const i = indexText('/nowhere/g.def', 'machine VALUE is a number\n    given value, gives bool\n        return given;\n    Proofs:\n    Answers int or float.\ndef one\n    given value');
  const on = (n, word) => help.explainAt(i, n, i.lines[n].indexOf(word) + 1, [i]);
  assert.equal(on(1, 'given').markdown, '**given**: the kinds the word takes');
  assert.equal(on(1, 'gives').markdown, '**gives**: the kind the C makes, or several');
  assert.equal(on(4, 'Answers').markdown, '**answers**: what the compiler works out');
  assert.match(on(4, 'float').markdown, /^\*\*float\*\*: A number with a fraction/);
  assert.ok(!/kinds the word takes/.test(JSON.stringify(on(2, 'given')))); // C
  assert.equal(on(6, 'given'), null); // of a def
});
test('a language of any name whose body is C is read as its library says', () => {
  const said = 'C, written another way.\n  takes    what comes in\n-----\nlanguage native\n    hook define WORD\n        WORD["in c"] is true.\n\n';
  const i = lib.indexText('/nowhere/n.def', said + 'native half of X\n    takes int\n        return X / 2;', lib.languageNames([said]));
  const at = i.lines.indexOf('    takes int');
  assert.equal(help.explainAt(i, at, 5, [i]).markdown, '**takes**: what comes in');
  assert.match(help.explainAt(i, at + 1, i.lines[at + 1].indexOf('X'), [i]).markdown, /argument of `half of X`, here a `int`/);
});
test('a folder among the resources lists its files and their entries', () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-'));
  fs.mkdirSync(path.join(top, 'statements'));
  fs.writeFileSync(path.join(top, 'statements', 'prefer.def'),
    'How an entry and its hooks are written: see def-phrase\'s KERNEL.md.\n===\n\n`prefer A`: the lines after it take A\'s word. More here.\n---\nstatement prefer\n    words prefer FILES\n');
  fs.writeFileSync(path.join(top, 'statements', 'shared.def'), 'A shared name.\n---\nstatement shared\n    words shared NAME\n');
  const file = path.join(top, 'app.def');
  const here = indexText(file, 'resources\n    statements\n');
  const said = help.explainAt(here, 1, 6, [here]).markdown;
  assert.match(said, /the folder statements, 2 files/);
  assert.match(said, /prefer\.def\n {4}`statement prefer`: `prefer A`: the lines after it take A's word\./);
  assert.doesNotMatch(said, /KERNEL\.md|More here/);
  assert.match(said, /shared\.def\n {4}`statement shared`: A shared name\./);
});

test('a phrase whose place may be left out is found with it and without', () => {
  const own = indexText('/nowhere/left.def', 'statement NAME is VALUE when left out\n    hook define WORD\n        WORD["left out"] is "NAME is VALUE"\n\ndef AMOUNT pounds REST\n        REST is 0 when left out\n    AMOUNT * 100 + REST');
  const names = lib.languageNames([DECLARED, own.lines.join('\n')]);
  const i = lib.indexText('/nowhere/left.def', own.lines.join('\n'), names);
  assert.deepStrictEqual(i.defs.map(d => d.pattern), ['A0 pounds A1', 'A0 pounds']);
  assert.strictEqual(lib.findDefinitions('say 2 pounds', 7, [i])[0].line, 4);
});

test('every fact of the kernel has help, and no other has', { skip: !fs.existsSync(kernel) && 'no def-phrase beside this folder' }, () => {
  const page = fs.readFileSync(kernel, 'utf8');
  const told = new Set([...page.matchAll(/^\|.*$/gm)].flatMap(([row]) => [...row.split('|')[1].matchAll(/`(?:WORD|LINE)\["([^"]+)"\]`/g)].map(m => m[1])).filter(fact => fact !== 'FACT'));
  const ofTheLanguage = ['prefer', 'prefer below', 'prefer within', 'part'];
  assert.deepEqual(Object.keys(FACTS).filter(fact => !ofTheLanguage.includes(fact)).sort(), [...told].filter(fact => !['text', 'phrase', 'took'].includes(fact)).sort());
});
