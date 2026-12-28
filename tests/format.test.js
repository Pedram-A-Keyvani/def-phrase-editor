// Format Document: how a file reads best, with what it means the same.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const lib = require('../lib.js');
const { formatText, libraryOf } = require('../format.js');
const { indexText, DECLARED, NAMES } = require('./declared.js');

const WORDS = NAMES + ['A + B', 'A * B', 'A < B', 'say VALUE', 'VALUE when QUESTION', 'AMOUNT km/h'].map(phrase => `machine ${phrase}\n    given value\n`).join('');
const formatted = text => {
  const index = indexText('/a.def', text), words = indexText('/w.def', WORDS);
  return formatText(text, lib.languageNames([DECLARED, WORDS, text]), libraryOf([index, words]));
};
const looks = (from, to, why) => {
  assert.equal(formatted(from), to, why);
  assert.equal(formatted(to), to, 'formatted again, it is the same');
};

test('sentences: one space between two, and a capital first, but beside a `:` or a `;`', () => {
  looks('total is 1.   say total  .\n', 'Total is 1. Say total.\n');
  looks('for each n in xs: Say n.\ntotal > 3? say "Big  one".\n', 'For each n in xs: say n.\nTotal > 3? Say "Big  one".\n');
  looks('x is 1. n goes up.\n', 'x is 1. n goes up.\n', 'a name of one letter stays');
  looks('def f A\n    A when A<3;\n    Otherwise 2.\n', 'def f A\n    A when A < 3;\n    otherwise 2.\n', 'the place `A` stays a place');
  looks('total is the sum\nof numbers.\n', 'Total is the sum\nof numbers.\n', 'a line that goes on starts no sentence');
});

test('spaces around commas, brackets and the signs of the library, but none in a name', () => {
  looks('total is [1,2 ,3].\nsay ( total+1 )*2.\n', 'Total is [1, 2, 3].\nSay (total + 1) * 2.\n');
  looks('say "a,b+c" when total<3.\n', 'Say "a,b+c" when total < 3.\n', 'a text stays');
  looks('say 5 km/h.\na+b is 3.\nsay a+b.\n', 'Say 5 km/h.\na+b is 3.\nSay a+b.\n');
  looks('say total.x.\n', 'Say total.x.\n', 'what is no sentence is the compiler\'s to say');
});

test('four spaces a level, and what is said of a word at two', () => {
  looks('def f N\n      N is a word.\n  total > 3?\n   say 1.\n  say 2.\n', 'def f N\n        N is a word.\n    Total > 3?\n        Say 1.\n    Say 2.\n');
  looks('def f N\n\tsay N.\n', 'def f N\n    Say N.\n');
  const wrong = 'Repeat 2 times:\n        Say 1.\n    Say 2.\n';
  assert.equal(formatted(wrong), wrong, 'an indentation that matches nothing is the compiler\'s to say');
});

test('empty lines: over a word and `resources`, one at most, none under what opens a block', () => {
  looks('def f N\n\n    N.\n\n\ndef g N\n    Say N.\n    N.\ndef h N\n    N.\nsay 1.\nresources\n\n    lib/console\n    lib/math\n',
    'def f N\n    N.\n\ndef g N\n    Say N.\n    N.\n\ndef h N\n    N.\n\nSay 1.\n\nresources\n    lib/console\n    lib/math\n');
  looks('def one\n    1.\ndef two\n    2.\n', 'def one\n    1.\ndef two\n    2.\n', 'words of a line each stay together');
});

test('a wide line breaks after a sentence, then at what is beside a `:`, then before a word that holds it together', () => {
  const long = 'a text that is as long as half of a line, and more';
  looks(`Say "${long}". Say "${long}".\n`, `Say "${long}".\nSay "${long}".\n`);
  looks(`For each n in xs + "${long}": say "${long}" n.\n`, `For each n in xs + "${long}":\n    Say "${long}" n.\n`);
  looks(`"${long}" when total < 3; "${long}" when total < 4.\n`, `"${long}" when total < 3;\n"${long}" when total < 4.\n`);
  const text = `say "${'x'.repeat(130)}".\n`;
  assert.equal(formatted(text), 'S' + text.slice(1), 'a text is never cut');
});

test('a comment and C stay as they are written', () => {
  const c = 'machine f N\n        N decides.\n    given int, gives int\n        int  a=1,b;   /* so */\n        return N;\n';
  looks(c, c);
  looks('Repeat 2 times:\n  say 1.\n\n  a  note,as written\n  ---\n  say 2.\n', 'Repeat 2 times:\n    Say 1.\n\n    a  note,as written\n    ------------------\n    Say 2.\n', 'it moves with what is under it');
});

test('the library and the samples have this look already', () => {
  const roots = ['def-phrase-lib', 'def-phrase-sample'].map(name => path.join(__dirname, '..', '..', name)).filter(root => fs.existsSync(root));
  const files = roots.flatMap(root => fs.readdirSync(root, { recursive: true }).filter(f => f.endsWith('.def')).map(f => path.join(root, f)));
  const texts = files.map(f => fs.readFileSync(f, 'utf8')), languages = lib.languageNames(texts);
  const library = libraryOf(files.map((f, i) => lib.indexText(f, texts[i], languages)));
  files.forEach((f, i) => assert.equal(formatText(texts[i], languages, library), texts[i], f));
});
