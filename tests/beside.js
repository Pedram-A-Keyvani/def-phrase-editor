// What lies beside this folder, for the tests that need more than the editor: the compiler, the library, and every
// folder with .def files. No name of a library is here: the library is the folder whose chapters have the language `def`.
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const up = path.join(__dirname, '..', '..');
const home = path.join(up, 'def-phrase');
const inside = folder => { try { return fs.readdirSync(folder, { withFileTypes: true }).filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => path.join(folder, e.name)); } catch { return []; } };
const hasWords = folder => fs.readdirSync(folder).some(file => file.endsWith('.def'));
// the folders beside this one with words in them, but the compiler's own, whose tests are written wrong on purpose
const written = inside(up).filter(folder => folder !== home && inside(folder).some(hasWords));

exports.compiler = path.join(home, require('../lib').COMPILER);
exports.kernel = path.join(home, 'KERNEL.md');
exports.written = written;
exports.library = process.env.DEF_PHRASE_LIB || written.find(folder => inside(folder).flatMap(inside).some(part => fs.existsSync(path.join(part, 'def.def')))) || '';
exports.noLibrary = !exports.library && 'no library beside this folder';
exports.notReady = !(fs.existsSync(exports.compiler) && exports.library) && 'no def-phrase, or no library, beside this folder';
// every .def file of the chapters of a library; its tests are no chapter, and are written wrong on purpose too
exports.filesOf = folder => inside(folder).filter(chapter => path.basename(chapter) !== 'tests').flatMap(chapter => require('../lib').filesIn(chapter, true));
