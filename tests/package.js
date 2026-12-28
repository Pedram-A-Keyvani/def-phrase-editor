// The package.txt of an app for a test: it starts in START and takes every chapter of the library in FOLDER.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const LIB = 'github.com/someone/words'; // the folder stands in for it

module.exports = (start, folder) => {
  const chapters = fs.readdirSync(folder).filter(name => {
    const inside = path.join(folder, name);
    return fs.statSync(inside).isDirectory() && fs.readdirSync(inside).some(file => file.endsWith('.def'));
  });
  return `start ${start}\n\nlib from ${LIB}\n${chapters.map(name => `    ${name} v0.1.0\n`).join('')}\nreplace ${LIB} => ${folder}\n`;
};
