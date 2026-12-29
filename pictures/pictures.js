// Draws the .def files of a repository as the extension colors them, for GitHub, which loads no extension:
//     node pictures.js REPOSITORY OUT
// OUT gets a folder for each folder with .def files, with a README.md that shows them, and a picture of each for a light and a dark page.
// It needs the compiler and the library beside this repository, built, and `npm ci` in this folder.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const vt = require('vscode-textmate'), oniguruma = require('vscode-oniguruma');
const live = require('../tests/live.js'), { compiler } = require('../tests/beside.js');
const palette = require('../palette.json');

// ---- the colors of a file: the grammar's, and over them those the extension gives (semantic tokens), as in VS Code

const OTHERS = [['comment', 'comment'], ['string', 'string'], ['constant.numeric', 'number'], ['constant.other.color', 'number'], ['entity.name.tag', 'keyword'],
  ['entity.other.attribute-name', 'variable'], ['support.type.property-name', 'word'], ['keyword', 'keyword'], ['storage', 'keyword'], ['variable', 'phrase']]; // C, HTML and CSS in a body
const TOKENS = ['phrase', 'variable', 'comment', 'word', 'keyword', 'word']; // the order of the extension's legend
const within = (scope, part) => scope === part || scope.startsWith(part + '.');
function styleOf(scopes) {
  for (const scope of [...scopes].reverse()) {
    const fits = palette.scopes.flatMap(([parts, name, font]) => parts.filter(part => within(scope, part)).map(part => ({ length: part.length, style: `${name} ${font}`.trim() })));
    if (fits.length) return fits.sort((a, b) => b.length - a.length)[0].style;
    const other = !scope.endsWith('.def') && OTHERS.find(([part]) => within(scope, part));
    if (other) return other[1];
  }
  return '';
}

async function grammar() {
  const others = path.join(__dirname, 'node_modules', 'tm-grammars', 'grammars');
  const files = { 'source.def': path.join(__dirname, '..', 'syntaxes', 'def.tmLanguage.json') };
  for (const [scope, name] of [['text.html.basic', 'html'], ['text.html.derivative', 'html-derivative'], ['source.css', 'css'], ['source.js', 'javascript'], ['source.c', 'c']]) files[scope] = path.join(others, name + '.json');
  await oniguruma.loadWASM(fs.readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm')).buffer);
  return new vt.Registry({
    onigLib: Promise.resolve({ createOnigScanner: patterns => new oniguruma.OnigScanner(patterns), createOnigString: text => new oniguruma.OnigString(text) }),
    loadGrammar: async scope => files[scope] ? vt.parseRawGrammar(fs.readFileSync(files[scope], 'utf8'), files[scope]) : null,
  }).loadGrammar('source.def');
}

// FILES, each as its lines, each line as its parts: [text, style]
async function colored(files) {
  const rules = await grammar(), extension = live.start(compiler, files), found = [];
  await extension.settled();
  for (const document of extension.documents) {
    await extension.colors(document); // the first answer is before the compiler's
    await extension.settled();
    const tokens = await extension.colors(document);
    let state = vt.INITIAL;
    found.push(document.getText().trimEnd().split('\n').map((text, n) => {
      const styles = Array(text.length).fill(''), read = rules.tokenizeLine(text, state);
      state = read.ruleStack;
      for (const token of read.tokens) styles.fill(styleOf(token.scopes), token.startIndex, token.endIndex);
      for (const [line, start, length, type] of tokens) if (line === n) styles.fill(TOKENS[type], start, start + length);
      const parts = [];
      for (let from = 0, to; from < text.length; from = to) {
        for (to = from; to < text.length && styles[to] === styles[from];) to++;
        parts.push([text.slice(from, to), styles[from]]);
      }
      return parts;
    }));
  }
  return found;
}

// ---- the picture

const SIZE = 13, WIDE = 7.8, HIGH = 20, EDGE = 16;
const escaped = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const PAGE = { light: ['#ffffff', '#d1d9e0'], dark: ['#0d1117', '#3d444d'] }; // GitHub's page, and its lines
function picture(lines, look) {
  const colors = palette.colors[look], [page, border] = PAGE[look];
  const longest = Math.max(60, ...lines.map(parts => [...parts.map(([text]) => text).join('')].length));
  const width = Math.ceil(longest * WIDE + 2 * EDGE), height = lines.length * HIGH + 2 * EDGE;
  const rows = lines.map((parts, n) => {
    let at = 0; // each part has its place and its width, whatever font the reader has
    return parts.map(([text, style]) => {
      const length = [...text].length, blank = /^\s*/.exec(text)[0].length, said = text.trim();
      const x = EDGE + (at + blank) * WIDE;
      at += length;
      return said && `<text x="${+x.toFixed(1)}" y="${EDGE + n * HIGH + 14}" textLength="${+([...said].length * WIDE).toFixed(1)}"${style ? ` class="${style}"` : ''}>${escaped(said)}</text>`;
    }).join('');
  }).filter(Boolean).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<style>text{font:${SIZE}px ui-monospace,SFMono-Regular,Menlo,Consolas,"DejaVu Sans Mono",monospace;fill:${colors.phrase};white-space:pre}.bold{font-weight:700}.italic{font-style:italic}${
  ['keyword', 'word', 'operator', 'flag', 'variable', 'string', 'number', 'comment'].map(name => `.${name}{fill:${colors[name]}}`).join('')}</style>
<rect x=".5" y=".5" width="${width - 1}" height="${height - 1}" rx="6" fill="${page}" stroke="${border}"/>
${rows}
</svg>
`;
}

// ---- the folders and their pages

const wordsIn = folder => fs.readdirSync(folder, { withFileTypes: true }).flatMap(one => {
  const at = path.join(folder, one.name);
  return one.name.startsWith('.') ? [] : one.isDirectory() ? wordsIn(at) : one.name.endsWith('.def') ? [at] : [];
});

// draws FOLDER of ROOT: one with a package.txt has its packages installed first, and is read there
async function draw(root, folder, out) {
  const from = path.join(root, folder), home = fs.existsSync(path.join(from, 'package.txt')) ? live.asInstalled(from) : from;
  const files = wordsIn(home), drawn = await colored(files);
  files.forEach((file, i) => {
    const at = path.join(out, folder, path.relative(home, file));
    fs.mkdirSync(path.dirname(at), { recursive: true });
    for (const look of ['light', 'dark']) fs.writeFileSync(`${at}.${look}.svg`, picture(drawn[i], look));
  });
}

function pages(root, folders, out) {
  const editor = require('../package.json').repository.url, repository = editor.replace(/[^/]*$/, path.basename(root)), source = `${repository}/blob/main/`; // beside it there too
  const note = `Drawn by the [def-phrase extension](${editor}) from what is on \`main\`: do not change it here.`;
  for (const folder of folders) {
    const story = path.basename(folder) + '.def'; // it comes first
    const files = wordsIn(path.join(root, folder)).map(file => path.relative(path.join(root, folder), file).split(path.sep).join('/')).sort((a, b) => (b === story) - (a === story) || a.localeCompare(b));
    fs.writeFileSync(path.join(out, folder, 'README.md'), [`# ${folder}`, note, ...files.map(file => `## [${file}](${source}${folder}/${file})

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="${encodeURI(file)}.dark.svg">
  <img alt="The code of ${file}" src="${encodeURI(file)}.light.svg">
</picture>`)].join('\n\n') + '\n');
  }
  fs.writeFileSync(path.join(out, 'README.md'), [`# ${path.basename(root)}, in color`, note, folders.map(folder => `- [${folder}](${folder}/README.md)`).join('\n')].join('\n\n') + '\n');
}

async function main([root, out, folder]) {
  if (folder) return draw(root, folder, out);
  root = path.resolve(root), out = path.resolve(out);
  const folders = fs.readdirSync(root, { withFileTypes: true }).filter(one => one.isDirectory() && !one.name.startsWith('.') && wordsIn(path.join(root, one.name)).length).map(one => one.name);
  const left = [...folders];
  const one = async () => { // each folder in a process of its own: its app has packages of its own
    for (let next; (next = left.shift());) await new Promise((done, failed) => spawn(process.execPath, [__filename, root, out, next], { stdio: 'inherit' })
      .on('exit', code => code ? failed(new Error(`${next} was not drawn`)) : done()));
  };
  await Promise.all([one(), one(), one(), one()]);
  pages(root, folders, out);
}
main(process.argv.slice(2)).then(() => process.exit(0), error => { console.error(error); process.exit(1); });
