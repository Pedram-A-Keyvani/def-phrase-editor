// What a person sees is right, and fast: node --test tests/right.test.js
// Every word of every app beside this folder, against what the compiler says of it. The apps have their packages
// installed, as on the computer of a person, and the extension is asked as VS Code asks it. No release without it.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { compiler, notReady } = require('./beside');
const lib = require('../lib');
const live = require('./live');

// What the compiler says of FILE, word by word, read here on its own: a place of the file -> the phrase whose fixed word is
// there, or '' for a name or a value. Only what stands in the file as the compiler read it.
function told(file) {
  const lines = fs.readFileSync(file, 'utf8').split('\n'), places = new Map();
  let words = [];
  let said = '';
  try { said = execFileSync(compiler, ['read', file], { encoding: 'utf8', maxBuffer: 16e6, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (error) {
    if (!/uses no language that reads its lines/.test(error.stderr)) throw error;
  }
  for (const row of said.split('\n').map(one => one.split('\t'))) {
    if (row.length < 4) continue;
    if (row[1] !== '=') { words.push(row); continue; }
    if (!row[4]) { words = []; continue; } // a line that a statement made: it stands nowhere in the file
    const pieces = row[4].split(',').map(one => one.split(':').map(Number));
    pieces.forEach(([from, line, at], i) => {
      const text = row[2].slice(from, i + 1 < pieces.length ? pieces[i + 1][0] : undefined).trimEnd(), whole = lines[line - 1];
      const start = whole.length - whole.trimStart().length + at;
      if (whole.slice(start, start + text.length).toLowerCase() !== text.toLowerCase()) return; // written another way
      for (const word of text.matchAll(/[\p{L}\p{Nd}_-]+/gu)) {
        if ((text.slice(0, word.index).match(/"/g) || []).length % 2) continue; // in a text
        const place = from + word.index, has = spans => spans.split(',').some(span => { const [a, b] = span.split('-').map(Number); return a <= place && place < b; });
        const phrase = words.find(one => has(one[1]));
        // a part it reads only when the word that has it runs (`the count of (each card in hand)`) is not told word by word
        const parts = words.flatMap(one => one[2].split(',').filter(Boolean).map(span => span.split('-').map(Number))).filter(([a, b]) => a <= place && place < b);
        const [a, b] = parts.sort((x, y) => x[1] - x[0] - (y[1] - y[0]))[0] || [0, row[2].length];
        if (!phrase && /[^\s,]\s+[^\s,]/.test(row[2].slice(a, b).replace(/"[^"]*"/g, '""').replace(/,\s+/g, ','))) continue;
        places.set(`${line - 1}:${start + word.index}`, { word: word[0], phrase: phrase ? phrase[3] : '' });
      }
    });
    words = [];
  }
  return places;
}
const same = (a, b) => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim();
const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];

// a release runs with NOTHING_SKIPPED: without the compiler, the library and the apps, these tests say nothing
test('there are apps to look at', { skip: !process.env.NOTHING_SKIPPED && (notReady || !live.apps.length) && 'no compiler, library or apps beside this folder' }, () => {
  assert.equal(notReady, false);
  assert.ok(live.apps.length, 'no apps beside this folder');
});

test('packages not on this computer, and a compiler too old for them: one message each, and the words of the file still work', { skip: process.platform === 'win32' && 'the compiler here is a script' }, async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-waits-')), app = path.join(home, 'app'), packages = path.join(home, 'packages');
  fs.mkdirSync(app);
  const old = path.join(home, 'old'), file = path.join(app, 'main.def'), kept = path.join(packages, 'example.com/words/all@v0.1.0');
  fs.writeFileSync(old, '#!/bin/sh\n[ "$1" = --version ] && echo "def-phrase v0.1.0" && exit 0\necho "cannot read this" >&2\nexit 1\n', { mode: 0o755 });
  fs.writeFileSync(path.join(app, 'package.txt'), 'start main.def\n\nlib from example.com/words\n    all v0.1.0\n');
  fs.writeFileSync(file, 'say hello\n\ndef hello\n    "hi"\n\nresources\n    lib/all\n');
  process.env.DEF_PHRASE_PKG = packages;
  const messages = async () => {
    const editor = live.start(old, [file]);
    try {
      await editor.settled();
      assert.match(String((await editor.hover(editor.documents[0], 0, 5)).contents.value), /hello/, 'a word of the file has its hover');
      return { said: editor.said.filter(line => line.startsWith('MESSAGE')), problems: (editor.problems.get(file) || []).map(one => one.message) };
    } finally { editor.stop(); }
  };
  try {
    const missing = await messages();
    assert.equal(missing.said.length, 1);
    assert.match(missing.said[0], /app uses a package that is not on this computer yet/);
    fs.mkdirSync(path.join(kept, 'all'), { recursive: true });
    fs.writeFileSync(path.join(kept, 'package.txt'), 'needs def-phrase v0.2.0\n');
    const tooOld = await messages();
    assert.equal(tooOld.said.length, 1);
    assert.match(tooOld.said[0], /app is for def-phrase v0\.2\.0 or newer, and this one is v0\.1\.0/);
    assert.equal(tooOld.problems.length, 1);
    assert.match(tooOld.problems[0], /install the newer one/);
  } finally { delete process.env.DEF_PHRASE_PKG; fs.rmSync(home, { recursive: true, force: true }); }
});

for (const folder of notReady ? [] : live.apps) {
  test(`${path.basename(folder)}: every word is explained and colored as the compiler reads it, at once`, { timeout: 120000 }, async () => {
    const app = live.asInstalled(folder), story = lib.startOf(app);
    const files = lib.worldOf(path.join(app, story)).files.filter(file => file.startsWith(app + path.sep)).sort((a, b) => (b === path.join(app, story)) - (a === path.join(app, story)));
    const start = Date.now(), editor = live.start(compiler, files);
    try {
      const open = [];
      for (const document of editor.documents) { const from = Date.now(); await editor.colors(document); open.push(Date.now() - from); }
      assert.ok(open[0] < 3000, `the first file has its colors after ${open[0]} ms, without waiting for the compiler`);
      await editor.settled();
      assert.equal(editor.most, 1, 'one compiler at a time');
      const wrong = [], hovers = [], typing = [];
      let asked = 0;
      for (const document of editor.documents) {
        const file = document.uri.fsPath, name = path.relative(app, file), places = told(file);
        const colors = await editor.colors(document);
        const says = async (line, column, { word, phrase }, when) => {
          const at = `${when}${name}:${line + 1}:${column + 1} \`${word}\``, from = Date.now();
          const hover = await editor.hover(document, line, column), number = /^[\d.]+$/.test(word);
          hovers.push(Date.now() - from), asked++;
          const text = hover ? String(hover.contents.value) : '';
          const named = /gets its first value here/.test(text);
          if (phrase) { // a value said once, `with bet`, is a word of the phrase and a name: the hover says both
            if (named && !text.includes(phrase) && !/Its value is \*\*/.test(text)) wrong.push(`${at} is of the phrase \`${phrase}\`, and the hover says it is a name`);
            else if (!text) wrong.push(`${at} is of the phrase \`${phrase}\`, and has no hover`);
            else if (!text.includes(phrase) && !(await fits(editor, document, line, column, phrase))) wrong.push(`${at} is of the phrase \`${phrase}\`, and the hover is of another: ${text.slice(0, 90).replace(/\s+/g, ' ')}`);
          } else if (!number && text && !named && !/^\*\*[^*]+\*\* is what \w+ is given/.test(text) && !text.startsWith(`**${word}**: argument of`) && !text.includes(`\`${word}\``)) wrong.push(`${at} is a name or a value, and the hover is of a phrase: ${text.slice(0, 90).replace(/\s+/g, ' ')}`);
          else if (named) { // where it is set is in sight: this file, or the one `NAME from FILE` names
            const target = await editor.definition(document, line, column), to = [target].flat()[0];
            if (!to || !(to.targetUri.fsPath.startsWith(app))) wrong.push(`${at} is said to be set in ${to && to.targetUri.fsPath}`);
          }
        };
        for (const [place, said] of places) {
          const [line, column] = place.split(':').map(Number);
          await says(line, column, said, '');
          const color = colors.find(([l, from, length]) => l === line && from <= column && column < from + length);
          if (said.phrase && !color) wrong.push(`${name}:${line + 1}:${column + 1} \`${said.word}\` of \`${said.phrase}\` has no color`);
          else if (said.phrase && color[3] === 1) wrong.push(`${name}:${line + 1}:${column + 1} \`${said.word}\` of \`${said.phrase}\` has the color of a name`);
          else if (!said.phrase && color && color[3] === 0) wrong.push(`${name}:${line + 1}:${column + 1} \`${said.word}\` is a name or a value, with the color of a phrase`);
        }
        // the same while the file is typed in, a line further down
        const text = document.getText();
        if (/^\S/.test(text)) {
          for (const typed of ['S', 'Sa', 'Say']) {
            document.type(`${typed}\n${text}`);
            const from = Date.now();
            await editor.colors(document);
            typing.push(Date.now() - from);
          }
          for (const [place, said] of [...places].filter((_, i) => i % 5 === 0)) {
            const [line, column] = place.split(':').map(Number);
            await says(line + 1, column, said, 'while typing, ');
          }
          document.back();
        }
      }
      assert.ok(asked || !files.length, 'the compiler says how the words are read');
      assert.deepEqual(wrong, [], `${wrong.length} of ${asked} words are shown wrong`);
      // the limits are far over what it takes, for a slow computer, and far under what a person notices
      if (typing.length) assert.ok(median(typing) < 100, `a key takes ${median(typing)} ms`);
      if (hovers.length) assert.ok(median(hovers) < 50, `a hover takes ${median(hovers)} ms`);
      assert.deepEqual([...editor.problems.values()].flat().map(one => one.message), [], 'no file has a problem');
      assert.deepEqual(editor.said.filter(line => /^ERROR|Error:|^MESSAGE/.test(line)), []);
      if (process.env.TIMES) console.log(path.basename(app), `${asked} words, open ${open[0]} ms, a key ${median(typing.length ? typing : [0])} ms, a hover ${median(hovers)} ms, all ${Date.now() - start} ms`);
    } finally { editor.stop(); delete process.env.DEF_PHRASE_PKG; }
  });
}
// a word made with others has a hover without its phrase in words: it goes to the line that makes it
async function fits(editor, document, line, column, phrase) {
  const target = [await editor.definition(document, line, column)].flat()[0];
  if (!target) return false;
  const made = (target.targetUri.fsPath === document.uri.fsPath ? document.getText() : fs.readFileSync(target.targetUri.fsPath, 'utf8')).split('\n')[target.targetRange.start.line] || '';
  const words = phrase.split(/\s+/).filter(word => !/^[A-Z][A-Z\d]*$/.test(word) && /\p{L}/u.test(word));
  return same(made, phrase) || words.every(word => made.toLowerCase().includes(word.toLowerCase().replace(/s$/, ''))) || /^(?:machine|an? )/i.test(made);
}
