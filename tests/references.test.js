// Find All References: node --test tests/references.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const lib = require('../lib');
const { library, noLibrary, filesOf } = require('./beside');
const { indexText, NAMES, DECLARED } = require('./declared.js');

const indexFiles = files => {
  const languages = lib.languageNames([DECLARED, ...files.map(f => f[1])]);
  return files.map(([file, text]) => lib.indexText(file, text, languages));
};
const places = refs => refs.map(r => `${path.basename(r.file)}:${r.line + 1}:${r.start}`);

test('a def: its definition and every use of its fixed words', () => {
  const indexes = indexFiles([
    ['main.def', ['start the website with the settings in "settings.toml"', '', 'resources', '    def/running'].join('\n')],
    ['def/running.def', [
      'def start the website with the settings in A0',
      '    say A0',
      '',
      'Example: start the website with the settings in "settings.toml"',
      '---',
    ].join('\n')],
  ]);
  const def = indexes[1].defs.find(d => d.pattern === 'start the website with the settings in A0');
  assert.deepEqual(places(lib.referencesForPhrase(def, indexes)), ['running.def:1:4', 'main.def:1:0']);
  // the range is the phrase, not its argument
  const ref = lib.referencesForPhrase(def, indexes).find(r => r.file === 'main.def');
  assert.equal('start the website with the settings in "settings.toml"'.slice(ref.start, ref.end),
    'start the website with the settings in');
});

test('two defs with almost the same name do not share references', () => {
  const indexes = indexFiles([
    ['main.def', [
      'def take the settings',
      '    say "first"',
      'def take the settings again',
      '    say "second"',
      'take the settings',
      'take the settings again',
      'take the settings, or if that fails, say "oops"',
    ].join('\n')],
  ]);
  const lines = def => lib.referencesForPhrase(def, indexes).map(r => r.line + 1);
  assert.deepEqual(lines(indexes[0].defs.find(d => d.pattern === 'take the settings')), [1, 5, 7]);
  assert.deepEqual(lines(indexes[0].defs.find(d => d.pattern === 'take the settings again')), [3, 6]);
});

test('a variable: where it gets its value and where it is used', () => {
  const indexes = indexFiles([
    ['main.def', ['shared port is 8000', 'say port', 'port is 9000', '', 'port is a comment', '---'].join('\n')], ['names.def', NAMES + '\nstatement shared NAME\n'],
  ]);
  assert.deepEqual(places(lib.referencesForVariable('port', 'main.def', indexes)),
    ['main.def:1:7', 'main.def:2:4', 'main.def:3:0']);
});

test('an entry: its declaration and its uses', () => {
  const indexes = indexFiles([
    ['main.def', ['statement shared', '    hook define', '        self->word->naming = true;', '', 'shared port is 8000'].join('\n')],
  ]);
  assert.deepEqual(places(lib.referencesForWord('shared', indexes)), ['main.def:1:10', 'main.def:5:0']);
});

test('an HTML field: its uses and where it gets its value', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-refs-'));
  try {
    const main = path.join(root, 'main.def');
    const view = path.join(root, 'view.def');
    const language = path.join(root, 'language.def');
    fs.writeFileSync(main, 'shared port is 8000\n\nstatement shared NAME\n');
    fs.writeFileSync(view, ['html page', '    <p>{port}</p>', '    <p>{port} again</p>'].join('\n'));
    fs.writeFileSync(language, ['language html', '    hook define', '        self->word->reads = BODY_VERSIONS;'].join('\n'));
    const indexes = indexFiles([
      [main, fs.readFileSync(main, 'utf8')], [view, fs.readFileSync(view, 'utf8')],
      [language, fs.readFileSync(language, 'utf8')],
    ]);
    const refs = lib.referencesForHtml({ kind: 'field', value: 'port' }, view, indexes);
    assert.deepEqual(refs.map(r => `${path.basename(r.file)}:${r.line + 1}`).sort(),
      ['main.def:1', 'view.def:2', 'view.def:3']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the words the kernel reads have help where they are its words', () => {
  const at = (text, n, column) => lib.compilerWordAt(indexText('/w.def', text), n, column);
  const word = 'machine A0 + A1\n    given int, int, gives bool\n        return gives;';
  for (const [text, n, column, said] of [['resources\n    lib/a', 0, 3, 'resources'], [word, 1, 6, 'given'], [word, 1, 22, 'gives']])
    assert.equal((at(text, n, column) || {}).word, said, text);
  for (const [text, n, column] of [['say shared c', 0, 6], ['def A0 given', 0, 8], [word, 2, 16], ['resources x', 0, 3], [word, 0, 2]])
    assert.equal(at(text, n, column), null, text);
});

// every compiler word of every library file has help, and the C bodies have none
test('hover help covers every compiler word in the library files', { skip: noLibrary }, () => {
  const folder = library;
  const kinds = new Set(['value', 'int', 'float', 'text', 'list', 'table', 'bool', 'range', 'nothing']);
  let checked = 0;
  const files = filesOf(folder).map(file => [file, fs.readFileSync(file, 'utf8')]), languages = lib.languageNames(files.map(f => f[1]));
  for (const [file, text] of files) {
    const index = lib.indexText(file, text, languages);
    for (const [n, line] of index.lines.entries()) {
      const where = `${file}:${n + 1}: ${line}`;
      const words = [...line.matchAll(/[A-Za-z_][A-Za-z_0-9]*/g)];
      const expect = [];
      if (!index.commentLines.has(n) && /^ {4}given\b/.test(line)) for (const m of words) if (['given', 'gives', 'or'].includes(m[0]) || kinds.has(m[0])) expect.push(m[0]);
      for (const w of expect) {
        const at = words.find(m => m[0] === w);
        const found = lib.compilerWordAt(index, n, at.index + 1);
        assert.ok(found && found.word === w && found.help, `no help for ${w} at ${where}`);
        checked++;
      }
      if (/^ {8}/.test(line)) for (const m of words) assert.equal(lib.compilerWordAt(index, n, m.index + 1), null, `help inside C at ${where}`);
    }
  }
  assert.ok(checked > 300, `only ${checked} words checked`);
});

test('every operator of the compiler library has a definition to jump to', { skip: noLibrary }, () => {
  const dir = library;
  const files = filesOf(dir).map(f => [f, fs.readFileSync(f, 'utf8')]);
  const indexes = indexFiles(files);
  for (const op of ['+', '-', '*', '/', '=', '>=', '>', '<=', '<']) {
    const line = `x is a ${op} b`;
    const found = lib.findDefinitions(line, line.indexOf(` ${op} `) + 1, indexes);
    assert.ok(found.length, `no definition for ${op}`);
  }
});

test('the words a library declares are found from where they are written', { skip: noLibrary }, () => {
  const dir = library;
  const files = filesOf(dir).map(f => [f, fs.readFileSync(f, 'utf8')]);
  const indexes = indexFiles(files);
  const at = (text, needle) => lib.entryWordAt(text, text.indexOf(needle) + 1, indexes);
  assert.equal(at('machine A0 - A1', 'machine').entry.name, 'machine');
  assert.equal(at('machine repeat A0 times BODY\n        BODY is under it', 'machine').entry.name, 'machine');
  assert.equal(at('shared c', 'shared c').entry.kind, 'statement');
  assert.equal(at('    for each OP in > <', 'for').entry.kind, 'flag');
  assert.equal(at('say A0', 'say'), null);
  assert.match(lib.entryDescription(indexes.find(i => i.file.endsWith(path.join('grammar', 'statements', 'statements.def'))), at('shared c', 'shared c').entry.line), /every word of the library shares/);
});

test('the C of an entry hook is not read as def-phrase, and a named hook is', () => {
  const text = [
    'statement level', '    words level LEVEL', '    hook define WORD', '        WORD["level"] is LEVEL',
    'statement old', '    hook define', '        self->word->level = 2;',
    'statement shared c', '    hook line LINE', '        LINE["shared c"] is true', '',
  ].join('\n');
  const index = lib.indexText('/x/flags.def', text, lib.languageNames([text]));
  assert.ok(!index.bodyLines.has(3), 'hook define WORD: def-phrase');
  assert.ok(index.bodyLines.has(6), 'hook define: C');
  assert.ok(!index.bodyLines.has(9), 'hook line LINE: def-phrase');
});

test('the hooks of the library with a NAME are def-phrase', { skip: noLibrary }, () => {
  let checked = 0;
  for (const file of lib.filesIn(path.join(library, 'grammar'), true)) {
    const text = fs.readFileSync(file, 'utf8');
    const index = lib.indexText(file, text, lib.languageNames([text]));
    let named = false; // under `hook line LINE`: def-phrase; under `hook line`: C
    text.split('\n').forEach((line, n) => {
      if (/^ {4}hook /.test(line)) named = /^ {4}hook \w+ [A-Z]\w*$/.test(line);
      if (named && /^ {8}\S/.test(line)) { assert.ok(!index.bodyLines.has(n), `${file} line ${n + 1} is def-phrase`); checked++; }
    });
  }
  assert.ok(checked > 15, `only ${checked} lines checked`);
});

test('a resource finds the chapters and packages an app lists', () => {
  const top = fs.mkdtempSync(path.join(require('os').tmpdir(), 'pkg-'));
  const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(top, file)), { recursive: true }); fs.writeFileSync(path.join(top, file), text); };
  for (const file of ['math/math.def', 'flags/for.def', 'flags/level.def', 'text/text.def']) write(`lib/${file}`, '');
  // two chapters of a book, each kept with the whole book as it was at its version; and a package without chapters
  for (const kept of ['cards@v0.1.0', 'deck@v0.2.0']) {
    write(`cache/example.test/book/${kept}/package.txt`, 'lib from example.test/lib\n    math v0.1.0\n');
    for (const chapter of ['cards', 'deck']) write(`cache/example.test/book/${kept}/${chapter}/${chapter}.def`, '');
  }
  write('cache/example.test/other@v1.0.0/package.txt', 'lib from example.test/lib\n    math v0.1.0\n');
  write('cache/example.test/other@v1.0.0/circle.def', '');
  write('cache/example.test/lib/math@v0.1.0/math/math.def', '');
  write('app/package.txt', 'start app.def\n\nlib from example.test/lib\n    math   v0.1.0\n    flags  v0.1.0\n\nbook from example.test/book\n    deck  v0.2.0\n\nother from example.test/other v1.0.0\nnear from ../beside\nreplace example.test/lib => ../lib\n');
  write('app/package.sum', 'example.test/book cards/v0.1.0 abc\nexample.test/book deck/v0.2.0 abc\nexample.test/other v1.0.0 abc\n');
  for (const file of ['app/app.def', 'app/parts/part.def', 'app/flags/own.def', 'beside/bits/bits.def']) write(file, '');
  const before = process.env.DEF_PHRASE_PKG;
  process.env.DEF_PHRASE_PKG = path.join(top, 'cache');
  const at = file => path.join(top, ...file.split('/'));
  const names = (name, from = 'app/app.def') => lib.resolveImports(name, at(from)).map(f => path.relative(top, f).split(path.sep).join('/'));
  const deck = 'cache/example.test/book/deck@v0.2.0/deck/deck.def', cards = 'cache/example.test/book/cards@v0.1.0/cards/cards.def', circle = 'cache/example.test/other@v1.0.0/circle.def';
  assert.deepEqual(names('lib/math'), ['lib/math/math.def']);
  assert.deepEqual(names('example.test/lib/math'), []); // the address is not a name
  assert.deepEqual(names('lib/flags'), ['lib/flags/for.def', 'lib/flags/level.def']);
  assert.deepEqual(names('lib/flags/for'), ['lib/flags/for.def']);
  assert.deepEqual(names('lib/text'), []); // not listed
  assert.deepEqual(names('flags'), ['app/flags/own.def']);
  assert.deepEqual(names('lib/math', 'app/parts/part.def'), ['lib/math/math.def']);
  assert.deepEqual(names('other/circle'), [circle]);
  assert.deepEqual(names('near/bits'), ['beside/bits/bits.def']);
  assert.deepEqual(names('book/deck'), [deck]);
  assert.deepEqual(names('book/cards'), []); // deck uses it, the app does not list it
  assert.deepEqual([lib.useNameFor(at('app/app.def'), at(deck)), lib.useNameFor(at('app/app.def'), at('lib/flags/for.def'))], ['book/deck', 'lib/flags']);
  assert.deepEqual(lib.importNames(at('app/app.def')).filter(n => !n.startsWith('flags') && !n.startsWith('parts')), ['book/deck', 'lib/flags', 'lib/flags/for', 'lib/flags/level', 'lib/math', 'near/bits', 'other', 'other/circle']);
  assert.deepEqual(lib.missingPackages(at('app')), []);
  // a package sees what its own package.txt lists, and a chapter those beside it, by their own names
  assert.deepEqual(names('lib/math', circle), ['cache/example.test/lib/math@v0.1.0/math/math.def']);
  assert.deepEqual(names('cards', deck), ['cache/example.test/book/deck@v0.2.0/cards/cards.def']);
  assert.ok(lib.packagesFor(at('app/app.def')).find(p => p.address === 'example.test/book/deck').names.includes('cards'));
  assert.equal(lib.packageTarget(at('app/package.txt'), lib.packageWordAt('    deck  v0.2.0', 5, { name: 'book', address: 'example.test/book' })), path.dirname(at(deck)));
  if (before === undefined) delete process.env.DEF_PHRASE_PKG; else process.env.DEF_PHRASE_PKG = before;
  fs.rmSync(top, { recursive: true });
});

test('a chapter brings its parts, the folders in it with a file of their name, and a part finds another by its name', () => {
  const top = fs.mkdtempSync(path.join(require('os').tmpdir(), 'parts-'));
  for (const file of ['app.def', 'house/walls/walls.def', 'house/roof/roof.def', 'house/roof/tiles/tiles.def', 'house/yard/fence.def', 'package.txt']) {
    fs.mkdirSync(path.dirname(path.join(top, file)), { recursive: true });
    fs.writeFileSync(path.join(top, file), file === 'package.txt' ? 'start app.def\n' : '');
  }
  const names = (name, from) => lib.resolveImports(name, path.join(top, from)).map(f => path.relative(top, f).split(path.sep).join('/'));
  assert.deepEqual(names('house', 'app.def'), ['house/roof/roof.def', 'house/roof/tiles/tiles.def', 'house/walls/walls.def']);
  assert.deepEqual(names('walls', 'house/roof/tiles/tiles.def'), ['house/walls/walls.def']);
  assert.deepEqual(names('house/walls', 'app.def'), ['house/walls/walls.def']);
  fs.rmSync(top, { recursive: true });
});

test('a {name} in a block of html leads to what fills it in', () => {
  const page = path.join(__dirname, 'page.def');
  const view = path.join(__dirname, 'home.def');
  const indexes = indexFiles([
    [page, 'html site page\n    <style>{style}</style>\n    <p>{visits}</p>\n    <p>{lost}</p>\n\ncss site style\n    a { color: red; }\n\ndef the whole page\n    page is site page with "{style}" replaced by site style\n    page\n'],
    [view, 'def the visit data\n    data is a new table\n    put visits in data at "visits"\n    data\n'],
  ]);
  const at = (name, file = page) => lib.resolveHtmlReference({ kind: 'field', value: name }, file, indexes).map(t => [path.basename(t.file), t.line, t.label]);
  assert.deepEqual(at('style'), [['page.def', 9, 'is replaced by']]);
  assert.deepEqual(at('visits'), [['home.def', 2, 'is put in the answer by']]);
  assert.deepEqual(at('lost'), []);
  assert.ok(lib.languageNames(['kernel["languages"]["css"] is "html"\n']).has('css'));
});

test('capital arguments and a family in brackets lead to their definition', { skip: noLibrary }, () => {
  const file = path.join(__dirname, 'x.def');
  const indexes = indexFiles([[file, 'machine A SIGN B\n        for each SIGN in [>=, <]\n    given int, int, gives bool\n        return A SIGN B;\ndef PERCENT percent of WHOLE\n    PERCENT\n']]);
  for (const [line, needle, at] of [['x is a >= b', '>=', 0], ['x is a < b', '<', 0], ['say 5 percent of 80', 'percent', 4]]) {
    const found = lib.findDefinitions(line, line.indexOf(needle), indexes);
    assert.equal(found[0] && found[0].line, at, line);
  }
});

test('a literal word in capitals is part of the phrase', () => {
  const file = path.join(__dirname, 'x.def');
  const indexes = indexFiles([[file, 'def VALUE as HTML\n        HTML is a word\n    VALUE\n']]);
  assert.equal(lib.findDefinitions('say x as HTML', 'say x as HTML'.indexOf('HTML'), indexes).length, 1);
  assert.equal(lib.findDefinitions('say x as banana', 6, indexes).length, 0);
});

test('the resource `kernel as NAME` leads to the kernel library', () => {
    const file = path.join(__dirname, 'x.def');
    const index = lib.indexText(file, 'resources\n    kernel as self\n', lib.languageNames([]));
    assert.deepEqual(index.sequence[0], ['import', 'kernel']);
});

test('only the definitions the compiler says a file sees are offered', () => {
  const near = path.join(__dirname, 'near.def');
  const far = path.join(__dirname, 'far.def');
  const all = indexFiles([[near, 'def VALUE doubled\n    VALUE\ndef VALUE tripled\n    VALUE\n'], [far, 'def VALUE doubled\n    VALUE\n']]);
  const seen = lib.parseWords(`VALUE doubled\t${near}\t1\tvalues\n`);
  const kept = lib.keepSeen(all, all, seen);
  const hits = lib.findDefinitions('say 2 doubled', 8, kept);
  assert.deepEqual(hits.map(h => [h.file, h.line]), [[near, 0]]);
  assert.equal(lib.findDefinitions('say 2 tripled', 8, kept).length, 0);
});

test('the words of a package.txt line are told apart', () => {
  const at = (line, text) => { const w = lib.packageWordAt(line, line.indexOf(text) + 1); return w && [w.kind, w.value]; };
  assert.deepEqual(at('start website.def', 'start'), ['keyword', 'start']);
  assert.deepEqual(at('start website.def', 'website'), ['file', 'website.def']);
  const needs = 'geo from github.com/a/shapes v1.2.0 // note';
  assert.deepEqual(at(needs, 'github'), ['address', 'github.com/a/shapes']);
  assert.deepEqual(at(needs, 'v1'), ['version', 'v1.2.0']);
  assert.deepEqual(at(needs, 'geo'), ['name', 'geo']);
  assert.deepEqual(at(needs, 'from'), ['keyword', 'from']);
  assert.equal(at(needs, 'note'), null);
  assert.deepEqual(at('bmi from ../bmi', '../'), ['folder', '../bmi']);
  const lines = ['words from github.com/a/words', '    lists   v0.1.0', '', '    random  v0.2.0', 'start a.def'];
  assert.deepEqual([0, 1, 3, 4].map(n => lib.bookOver(lines, n)), [null, { name: 'words', address: 'github.com/a/words' }, { name: 'words', address: 'github.com/a/words' }, null]);
  const chapter = lib.packageWordAt(lines[3], 5, lib.bookOver(lines, 3));
  assert.deepEqual([chapter.kind, chapter.value, chapter.address], ['chapter', 'random', 'github.com/a/words/random']);
  assert.equal(lib.packageWordAt(lines[3], 13, lib.bookOver(lines, 3)).kind, 'version');
  const replace = 'replace github.com/a/shapes => ../shapes';
  assert.deepEqual(at(replace, '../shapes'), ['folder', '../shapes']);
  assert.deepEqual(at(replace, '=>'), ['keyword', '=>']);
  assert.equal(at('package github.com/a/shapes', 'github'), null);
  assert.deepEqual([at('packages in .packages', 'packages'), at('packages in .packages', 'in '), at('packages in .packages', '.p')], [['keyword', 'packages'], ['keyword', 'in'], ['folder', '.packages']]);
  assert.deepEqual([at('needs def-phrase v1.0.0', 'needs'), at('needs def-phrase v1.0.0', 'v1')], [['keyword', 'needs'], ['version', 'v1.0.0']]);
});
test('an app that says `packages in FOLDER` has its packages there, and they find each other', () => {
  const top = lib.asOpened(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-own-'))));
  const write = (file, text) => { const at = path.join(top, file); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, text); };
  const needs = 'lib from example.test/lib\n    math   v0.1.0\n';
  write('app/package.txt', `start app.def\npackages in .packages\n\n${needs}`);
  write('beside/package.txt', `start app.def\npackages in ../.shared\n\n${needs}`);
  for (const app of ['app', 'beside']) write(`${app}/app.def`, ''), write(`${app}/package.sum`, 'example.test/lib math/v0.1.0 abc\nexample.test/lib numbers/v0.1.0 abc\n');
  const app = path.join(top, 'app'), beside = path.join(top, 'beside');
  assert.deepEqual(lib.missingPackages(app), ['example.test/lib/math v0.1.0', 'example.test/lib/numbers v0.1.0']);
  for (const folder of ['app/.packages', '.shared']) {
    write(`${folder}/example.test/lib/math@v0.1.0/package.txt`, 'more from example.test/more\n    parts v0.2.0\n');
    write(`${folder}/example.test/lib/math@v0.1.0/math/math.def`, '');
    write(`${folder}/example.test/lib/numbers@v0.1.0/numbers/numbers.def`, '');
    write(`${folder}/example.test/more/parts@v0.2.0/parts/parts.def`, '');
  }
  assert.deepEqual([lib.missingPackages(app), lib.missingPackages(beside)], [[], []]);
  const names = (name, from) => lib.resolveImports(name, path.join(top, from)).map(f => path.relative(top, f).split(path.sep).join('/'));
  assert.deepEqual(names('lib/math', 'app/app.def'), ['app/.packages/example.test/lib/math@v0.1.0/math/math.def']);
  assert.deepEqual(names('lib/math', 'beside/app.def'), ['.shared/example.test/lib/math@v0.1.0/math/math.def']);
  assert.deepEqual(names('more/parts', 'app/.packages/example.test/lib/math@v0.1.0/math/math.def'), ['app/.packages/example.test/more/parts@v0.2.0/parts/parts.def']);
  assert.deepEqual(names('more/parts', '.shared/example.test/lib/math@v0.1.0/math/math.def'), ['.shared/example.test/more/parts@v0.2.0/parts/parts.def']);
  assert.ok(!lib.worldOf(path.join(app, 'app.def')).files.some(file => file.includes('numbers@v0.1.0' + path.sep + 'package')), 'a package is no chapter of the app');
  fs.rmSync(top, { recursive: true });
});
test('a statement is found by its words, in brackets or at any depth', () => {
  const libText = [
    'statement from', '    words from FILES', '    hook line LINE', '        LINE["prefer below"] is "FILES"', '',
    'statement part from', '    words ( PART from FILES )', '    hook line LINE', '        LINE["prefer within"] is "FILES"',
  ].join('\n');
  const index = indexText('/x/statements/from.def', libText);
  const at = (text, column) => { const hit = lib.entryWordAt(text, column, [index]); return hit && `${hit.entry.name} ${hit.start}-${hit.end}`; };
  assert.strictEqual(at('say "1 + 2 = " + (1 + 2 from lib/math)', 28), 'part from 24-28');
  assert.strictEqual(at('    from lib/math', 5), 'from 4-8');
  assert.strictEqual(at('say "from"', 6), null);
});
test('a statement named by its pattern is found by it', () => {
  const index = indexText('/x/statements/prefer.def', 'statement prefer FILES\n    hook line LINE\n        LINE["prefer"] is "FILES"\n\nstatement ( PART from FILES )\n    hook line LINE\n        LINE["prefer within"] is "FILES"\n');
  assert.deepStrictEqual(index.entries.map(e => e.name), ['prefer FILES', '( PART from FILES )']);
  const at = (text, column) => { const hit = lib.entryWordAt(text, column, [index]); return hit && `${hit.entry.name} ${hit.start}-${hit.end}`; };
  assert.strictEqual(at('prefer lib/math', 2), 'prefer FILES 0-6');
  assert.strictEqual(at('say (1 + 2 from lib/math)', 12), '( PART from FILES ) 11-15');
});
test('every word of a statement on a line, but none in a text', () => {
  const index = indexText('/x/statements/from.def', 'statement from FILES\n    hook line LINE\n\nstatement ( PART from FILES )\n    hook line LINE\n');
  const words = text => lib.statementWordsIn(text, index.entries).map(w => `${w.start}-${w.end}`);
  assert.deepStrictEqual(words('say "1 + 2 = " + (1 + 2 from lib/math)'), ['24-28']);
  assert.deepStrictEqual(words('from lib/math'), ['0-4']);
  assert.deepStrictEqual(words('say "(1 from lib/math)"'), []);
});
test('a `from` of a phrase is no statement: its FILES are file names, and those the file uses', () => {
  const index = indexText('/x/statements/from.def', 'statement from FILES\n    hook line LINE\n\nstatement ( PART from FILES )\n    hook line LINE\n');
  const files = lib.filesNamed('resources\n    lib/math\n    lib/vectors\n    shapes from parts/shapes\n', '/app/lib-conflict.def');
  assert.deepStrictEqual([...files].sort(), ['lib-conflict', 'lib/math', 'lib/vectors', 'parts/shapes']);
  const words = (text, named) => lib.statementWordsIn(text, index.entries, named).map(w => `${w.start}-${w.end}`);
  assert.deepStrictEqual(words('for each place in (numbers from 1 to (count of books))'), []);
  assert.deepStrictEqual(words('for each place in (numbers from 1 to (count of books))', files), []);
  assert.deepStrictEqual(words('say (1 + 2 from lib/math, lib/vectors)', files), ['11-15']);
  assert.deepStrictEqual(words('say (1 + 2 from lib/math and lib/vectors)', files), ['11-15']);
  assert.deepStrictEqual(words('say (1 + 2 from lib/math)', files), ['11-15']);
  assert.deepStrictEqual(words('say (5 from lib-conflict)', files), ['7-11']);
  // a name that is no file the file uses: the `from` of a phrase (`numbers from start to end`)
  assert.deepStrictEqual(words('say (letters from start)', files), []);
  assert.deepStrictEqual(words('from lib/math', files), ['0-4']);
  assert.deepStrictEqual(words('from here', files), []);
  const at = (text, column) => { const hit = lib.entryWordAt(text, column, [index], files); return hit && hit.entry.name; };
  assert.strictEqual(at('for each place in (numbers from 1 to (count of books))', 28), null);
  assert.strictEqual(at('say (1 + 2 from lib/math)', 12), '( PART from FILES )');
});

test('a variable name is one word, whatever is in it', () => {
  const indexes = indexFiles([
    ['main.def', ['a+b is 1', 'a/b is 2', 'a!~;b is 3', 'say a+b a/b a!~;b'].join('\n')], ['names.def', NAMES],
  ]);
  assert.deepEqual([...lib.variableNames(indexes)], ['a+b', 'a/b', 'a!~;b']);
  const math = indexFiles([['math.def', ['machine A SIGN B\n        for each SIGN CHECK in [+ add, - sub]'].join('\n')]]);
  assert.deepEqual(lib.findDefinitions('a + b', 2, math).map(def => def.pattern), ['A0 + A1'], 'spaces make the plus phrase');
  for (const [name, column] of [['a+b', 4], ['a/b', 8], ['a!~;b', 12]]) {
    assert.equal(lib.variableAt(indexes[0].lines[3], column, lib.namesAt(indexes[0], 3, indexes)).text, name);
    assert.deepEqual(lib.findVariable(name, 'main.def', indexes), { file: 'main.def', line: ['a+b', 'a/b', 'a!~;b'].indexOf(name) });
    assert.deepEqual(places(lib.referencesForVariable(name, 'main.def', indexes)),
      [`main.def:${['a+b', 'a/b', 'a!~;b'].indexOf(name) + 1}:0`, `main.def:4:${column}`]);
  }
});

test('a name said once, as the word of a phrase too: its uses have it, and the phrase is found with and without a value', () => {
  const indexes = indexFiles([['main.def', ['bet is 1', 'say odds with bet BET', 'say odds with bet', 'say odds with bet 5', '', 'def odds with bet BET and more', '    BET', '', 'def odds with bet BET', '    BET'].join('\n')], ['names.def', NAMES]]);
  assert.deepEqual(places(lib.referencesForVariable('bet', 'main.def', indexes)), ['main.def:1:0', 'main.def:3:14']);
  for (const line of ['say odds with bet', 'say odds with bet 5', 'say odds with bet and more']) assert.ok(lib.phrasesIn(line, indexes).some(([start, end]) => start === 4 && end >= 17), line);
});
