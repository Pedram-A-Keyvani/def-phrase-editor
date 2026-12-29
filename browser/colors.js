// The colors of a .def file whose app and packages are in memory (files.js): each line as spans, [start, end, name of a color in palette.json].
// A phrase has the page's own color, as it has the editor's.
'use strict';
const lib = require('../lib.js'), help = require('../help.js');
const palette = require('../palette.json');
const read = require('./grammar.js').reader(require('../syntaxes/def.tmLanguage.json'));
const { files } = require('./files.js');

const PLACES = [...palette.scopes.flatMap(([scopes, color]) => scopes.map(scope => [scope, color])), ['string', 'string'], ['comment', 'comment'], ['constant.numeric', 'number']];
const colorOf = scope => PLACES.find(([place]) => scope === place || scope.startsWith(place + '.'))?.[1] || '';
const KINDS = ['phrase', 'variable', 'comment', 'word', 'keyword', 'word']; // of help.tokensOf

exports.colorsOf = file => {
  const texts = new Map(lib.worldOf(file).files.map(one => [one, files.get(one)]));
  const languages = lib.languageNames([...texts.values()]);
  const all = [...texts].map(([one, text]) => lib.indexText(one, text, languages)), current = all.find(index => index.file === file);
  const styles = read(current.lines).map(scopes => scopes.map(colorOf));
  for (const [n, start, length, kind] of help.tokensOf(current, lib.visibleIndexes(file, all), null)) styles[n].fill(KINDS[kind], start, start + length);
  return styles.map(letters => {
    const spans = [];
    letters.forEach((color, i) => {
      const last = spans.at(-1);
      if (last && last[1] === i && last[2] === color) last[1]++; else if (color && color !== 'phrase') spans.push([i, i + 1, color]);
    });
    return spans;
  });
};
exports.palette = palette.colors;
