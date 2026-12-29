// What a library declares for its words, for a test whose files do not: the flags of a word,
// and how `not` denies a question. indexText reads a file as beside them.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const lib = require('../lib.js');

const flag = (name, ...facts) => `statement ${name}\n    hook define WORD\n${facts.map(fact => `        ${fact}\n`).join('')}\n`;
const DECLARED = [
  `A word whose body is C.
  given      the kinds the word takes
  gives      the kind the C makes, or
             several
  answers    what the compiler works out
  or         one of them
-----------------------------------------
language machine
    hook define WORD
        WORD["reads"] is "machine".
        WORD["in c"] is true.

`,
  flag('for each NAMES in ITEMS', 'WORD["one for each"] is "NAMES in ITEMS"'),
  flag('NAMES is a word', 'add "NAMES" to WORD["literal"]'),
  flag('NAME is set', 'WORD["has its name"] is "NAME"'),
  flag('SAID → OTHER', 'WORD["within"] is "SAID → OTHER"'),
  flag('NAMES is under it', 'add "NAMES" to WORD["indented"]'),
  flag('NAMES is worked out later', 'add "NAMES" to WORD["later"]'),
  flag('NAME decides', 'WORD["decides"] is "NAME"'),
  flag('ends the word', 'WORD["ends"] is true'),
  flag('c calls it NAME', 'WORD["c name"] is "NAME"'),
  'machine not QUESTION\n        is → is not\n        are → are not\n        has → does not have\n        VERBs → does not VERB\n        VERBes → does not VERB\n        VERBies → does not VERBy\n    answers not\n    given value, gives bool\n        return !dl_truth(QUESTION);\n',
  'statement shared c\n    hook line LINE\n        LINE["shared c"] is true\n\n',
  'what is under Proofs:\n---\nstatement Proofs:\n    hook line LINE\n        LINE["title of"] is "proofs"\n\n',
].join('');

// a phrase that names a value, for a test whose programs name some
exports.NAMES = 'machine NAME is VALUE\n        NAME is set\n    given value\n        SET(NAME, VALUE);\n';
exports.DECLARED = DECLARED;
exports.indexText = (file, text) => lib.indexText(file, text, lib.languageNames([DECLARED, text]));
// the file NAME of a library in a folder of its own, beside its find index INDEX
exports.inLibrary = (name, text, index) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-library-'));
  process.on('exit', () => fs.rmSync(folder, { recursive: true, force: true }));
  fs.writeFileSync(path.join(folder, 'find.index'), 'def-phrase index v1\n\n' + index);
  fs.writeFileSync(path.join(folder, name), text);
  return path.join(folder, name);
};
