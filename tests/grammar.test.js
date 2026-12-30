// Which language a definition's body is colored as: node --test tests/grammar.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const lib = require('../lib');
const grammar = require('../syntaxes/def.tmLanguage.json');

const bodies = Object.entries(grammar.repository)
  .filter(([name]) => name.endsWith('-def'))
  .map(([name, rule]) => [name.slice(0, -'-def'.length), new RegExp(rule.begin)]);
const bodyOf = line => bodies.filter(([, begin]) => begin.test(line)).map(([language]) => language);

test('a definition line opens a body in its language', () => {
  for (const [line, language] of [
    ['html site page', 'html'],
    ['css site style', 'css'],
    ['javascript web script', 'javascript'],
    ['sql NAME from TABLE', 'sql'],
  ]) assert.deepEqual(bodyOf(line), [language], line);
});

test('a C word opens C bodies under its given lines, and shared c opens C', () => {
  const machine = new RegExp(grammar.repository['machine-def'].begin);
  for (const line of ['machine A + B', 'machine give NAME', 'changes machine A0 - A1', 'machine a new table'])
    assert.ok(machine.test(line), line);
  for (const line of ['def NUMBER squared', 'say machine', '    machine A', '// machine A + B']) assert.ok(!machine.test(line), line);
  assert.ok(new RegExp(grammar.repository['shared-c-block'].begin).test('shared c'));
  const given = new RegExp(grammar.repository['machine-def'].patterns[0].begin);
  assert.ok(given.test('    given int, int gives bool'));
  assert.ok(!given.test('        return A > B;'));
});

test('a def-phrase line opens no body in another language', () => {
  const def = new RegExp(grammar.repository.def.match);
  for (const line of ['def say TEXT', 'def COUNT pairs REST', 'changes def NAME becomes its name',
    'def a page about html', 'say html', 'shared port is 8000', '    lib/math', '// html is a comment',
    'htmlish TEXT', 'language html', '    html TEXT']) assert.deepEqual(bodyOf(line), [], line);
  for (const line of ['def say TEXT', 'def COUNT pairs REST', 'changes def NAME becomes its name'])
    assert.ok(def.test(line), line);
});

// every definition in another language in the libraries next to this folder
const { library: LIBRARIES, noLibrary, filesOf } = require('./beside');
test('every such line in the libraries is recognized', { skip: noLibrary }, () => {
  const walk = folder => fs.readdirSync(folder, { withFileTypes: true }).flatMap(entry =>
    entry.name.startsWith('.') ? [] : entry.isDirectory() ? walk(path.join(folder, entry.name))
      : entry.name.endsWith('.def') ? [path.join(folder, entry.name)] : []);
  const files = walk(LIBRARIES).map(file => [file, fs.readFileSync(file, 'utf8')]);
  const languages = lib.languageNames(files.map(f => f[1]));
  let found = 0;
  for (const [file, text] of files) {
    const index = lib.indexText(file, text, languages);
    for (const def of index.defs) {
      if (!bodies.some(([language]) => language === def.language)) continue; // `def`, and one with no colors of its own
      found++;
      assert.deepEqual(bodyOf(index.lines[def.line]), [def.language], `${file}:${def.line + 1}`);
    }
  }
  assert.ok(found > 50, `only ${found} definitions found`);
});

test('the C of a machine word is under its given lines, and what is said of the word over them is not C', () => {
  const [given, ...others] = grammar.repository['machine-def'].patterns;
  assert.equal(given.patterns[0].patterns[0].include, 'source.c');
  assert.ok(!JSON.stringify(others).includes('source.c'));
  assert.deepEqual(others.slice(-1), [{ include: '#expression' }]);
});

test('the languages of the library whose body is C have their colors: run make_grammar.py when this fails', { skip: noLibrary }, () => {
  const languages = lib.languageNames(filesOf(LIBRARIES).map(file => fs.readFileSync(file, 'utf8')));
  const inC = [...languages.own].filter(([, own]) => own.inC);
  assert.ok(inC.length);
  for (const [name, own] of inC) {
    assert.ok(own.words.size, `the comment over ${name} lists no words of its lines`);
    for (const word of own.words) for (const rule of [grammar.repository[name + '-def'], grammar.repository[name + '-inside']])
      assert.ok(rule && new RegExp(rule.patterns[0].begin).test(`    ${word} int`), `${name}: ${word}`);
  }
});

test('a hook with a name is def-phrase, one without is C', () => {
  const named = new RegExp(grammar.repository['named-hook-line'].begin);
  const c = new RegExp(grammar.repository['on-line'].begin);
  for (const line of ['    hook define WORD', '    hook line LINE', '    hook body WORD']) {
    assert.ok(named.test(line), line);
    assert.ok(!c.test(line), line);
  }
  for (const moment of ['define', 'body', 'line', 'page', 'read', 'lines', 'done', 'command'])
    assert.ok(c.test('    hook ' + moment) && !named.test('    hook ' + moment), moment);
  assert.deepEqual(grammar.repository['named-hook-line'].patterns, [{ include: '#expression' }]);
  assert.ok(new RegExp(grammar.repository['words-line'].match).test('    words for NAMES in ITEMS'));
});

test('an answers line under a machine is colored', () => {
  const [answers] = grammar.repository['machine-def'].patterns;
  for (const line of ['    Answers int or float.', '    Answers and.', '    Answers +.', '    answers SIGN']) assert.ok(new RegExp(answers.begin).test(line), line);
});
