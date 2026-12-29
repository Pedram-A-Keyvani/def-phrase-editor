// The extension for browsers: its script as it is packed, on a page and a GitHub that are stand-ins: node --test tests/browser.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { DECLARED, NAMES } = require('./declared.js');

const program = 'What it is about.\n=================\n\nPrice is 3.\nSay "It costs " price.\n\nresources\n    lib/words';
const words = DECLARED + NAMES + '\nmachine say VALUE\n    given value\n        SAY(VALUE);\n';
const hash = letter => letter.repeat(40);
const blob = (file, letter) => ({ path: file, type: 'blob', sha: hash(letter) });
const GITHUB = {
  [`api.github.com/repos/me/app/git/trees/${hash('a')}?recursive=1`]: { tree: [blob('shop/shop.def', '1'), blob('shop/package.txt', '2'), blob('shop/package.sum', '3'), blob('other/other.def', '4')] },
  [`api.github.com/repos/me/lib/git/trees/${hash('b')}?recursive=1`]: { tree: [blob('words.def', '5')] },
  [`raw.githubusercontent.com/me/app/${hash('a')}/shop/shop.def`]: program,
  [`raw.githubusercontent.com/me/app/${hash('a')}/shop/package.txt`]: 'start shop.def\n\nlib from github.com/me/lib\n    words  v0.1.0\n',
  [`raw.githubusercontent.com/me/app/${hash('a')}/shop/package.sum`]: `github.com/me/lib words/v0.1.0 ${hash('b')}\n`,
  'raw.githubusercontent.com/me/app/main/shop/shop.def': program,
  'raw.githubusercontent.com/me/lib/words%2Fv0.1.0/words/words.def': words,
};

// what is colored on the page of shop.def: color -> its texts
async function shown(github, kept = {}, commit = hash('a')) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-browser-'));
  execFileSync('python3', [path.join(__dirname, '..', 'build_browser.py'), folder]);
  const lines = program.split('\n'), asked = [], highlights = new Map(), place = '/me/app/blob/main/shop/shop.def';
  const elements = lines.map((text, n) => ({ id: `LC${n + 1}`, textContent: text, node: { text, length: text.length } }));
  const made = `<script>{"currentOid":"${commit}"}</script>`;
  const page = {
    location: { origin: 'https://github.com', pathname: place }, console: { warn() {} }, setTimeout, URL, NodeFilter: { SHOW_TEXT: 4 },
    chrome: { storage: { local: { get: async key => (key in kept ? { [key]: kept[key] } : {}), set: async more => { Object.assign(kept, more); } } } },
    fetch: async address => {
      if (address === 'https://github.com' + place) return { ok: true, text: async () => made };
      const at = address.replace('https://', ''), found = github[at];
      asked.push(at);
      return { ok: found !== undefined, status: 404, text: async () => found, json: async () => found };
    },
    CSSStyleSheet: class { replaceSync(text) { this.text = text; } }, MutationObserver: class { observe() {} }, StaticRange: class { constructor(range) { Object.assign(this, range); } },
    Highlight: class { constructor(...ranges) { this.ranges = ranges; } }, CSS: { highlights }, matchMedia: () => ({ matches: false, addEventListener() {} }), getComputedStyle: () => ({ backgroundColor: 'rgb(13, 17, 23)' }),
    document: { body: {}, adoptedStyleSheets: [], querySelectorAll: () => elements, createTreeWalker: line => { let n = 0; return { nextNode() { this.currentNode = line.node; return n++ === 0; } }; } },
  };
  vm.runInNewContext(fs.readFileSync(path.join(folder, 'def-phrase.js'), 'utf8'), page);
  fs.rmSync(folder, { recursive: true, force: true });
  // colored twice: with the grammar, and with the words of its packages
  for (let i = 0, last = -1; i < 40 && last !== asked.length + highlights.size; i++) { last = asked.length + highlights.size; await new Promise(done => setTimeout(done, 200)); }
  const found = Object.fromEntries([...highlights].filter(([, one]) => one.ranges.length).map(([name, one]) => [name.replace('def-phrase-', ''), one.ranges.map(range => range.startContainer.text.slice(range.startOffset, range.endOffset))]));
  return { found, asked, kept, style: page.document.adoptedStyleSheets[0].text };
}

test('a page of GitHub is colored with the words of the packages of its app, each downloaded once', async () => {
  const { found, asked, kept, style } = await shown(GITHUB);
  assert.deepEqual(found.variable, ['Price', 'price']);
  assert.deepEqual(found.string, ['"It costs "', 'lib/words']);
  assert.deepEqual(found.number, ['3']);
  assert.deepEqual(found.comment, ['What it is about.', '=================']);
  assert.ok(found.word.includes('is'));
  assert.ok(!found.phrase, 'a phrase has the color of the page');
  assert.ok(!asked.some(one => one.includes('other')), 'no other app is downloaded');
  assert.ok(style.includes(require('../palette.json').colors.dark.variable), 'the dark palette, on a dark page');
  assert.deepEqual((await shown(GITHUB, kept)).asked, ['raw.githubusercontent.com/me/app/main/shop/shop.def'], 'the next time, only the file is');
});

test('without what GitHub does not give, the rest is colored', async () => {
  const { found } = await shown({});
  assert.deepEqual(found.string, ['"It costs "', 'lib/words']);
  assert.deepEqual(found.number, ['3']);
});

test('a branch is enough, when the page does not say its commit', async () => {
  const branch = Object.fromEntries(Object.entries(GITHUB).map(([at, said]) => [at.replace(hash('a'), 'main'), said]));
  assert.deepEqual((await shown(branch, {}, '')).found.variable, ['Price', 'price']);
});
