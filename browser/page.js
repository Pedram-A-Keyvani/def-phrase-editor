// Colors the .def file that a page of GitHub shows. The page stays as it is: the browser paints the letters (CSS highlights).
'use strict';
const { files } = require('./files.js');
const { colorsOf, palette } = require('./colors.js');
const store = (globalThis.browser || globalThis.chrome).storage.local;

const web = globalThis.content || globalThis; // Firefox: to ask as the page does, not as the extension, whom GitHub's lists refuse
const got = async (address, how) => { const answer = await web.fetch(address); if (!answer.ok) throw new Error(`${address}: ${answer.status}`); return answer[how](); };
// what never changes is kept: what git calls by its own hash
const kept = async (hash, get) => !/^[0-9a-f]{40}$/.test(hash) ? get() : (await store.get(hash))[hash] ?? get().then(async found => { await store.set({ [hash]: found }).catch(() => {}); return found; });
const missed = error => console.warn('def-phrase: some colors are missing,', error.message);
const encoded = file => file.split('/').map(encodeURIComponent).join('/');

// puts the .def files and package files of a folder of REPOSITORY, whose tree git calls HASH, in memory at `to`; those `wanted` picks
async function bring(repository, hash, version, from, to, wanted = () => true) {
  const inside = await kept(hash, async () => (await got(`https://api.github.com/repos/${repository}/git/trees/${hash}?recursive=1`, 'json')).tree
    .filter(one => one.type === 'blob' && /\.def$|(^|\/)package\.(txt|sum)$/.test(one.path)).map(one => [one.path, one.sha]));
  const left = inside.filter(([file]) => wanted(file, inside));
  const next = async () => {
    for (let one; (one = left.shift());) await kept(one[1], () => got(`https://raw.githubusercontent.com/${repository}/${version}/${encoded(from + one[0])}`, 'text'))
      .then(text => files.set(`${to}${one[0]}`, text), missed);
  };
  await Promise.all(Array.from({ length: 8 }, next)); // no more at once, for GitHub refuses many
}

// a chapter, by what package.sum says of it: `github.com/OWNER/NAME CHAPTER/v1.2.3 HASH`
const chapter = line => {
  const [, repository, name, version, hash] = /^github\.com\/(\S+)\s+(?:(\S+)\/)?(v[^\s/]+)\s+([0-9a-f]{40})$/.exec(line.trim()) || [], inside = name ? name + '/' : '';
  return hash && bring(repository, hash, encodeURIComponent(inside + version), inside, `/packages/github.com/${repository}${name ? '/' + name : ''}@${version}/${inside}`).catch(missed);
};

// brings the app of the file at NAMES, the branch's name and then the file's, as COMMIT has it, or the branch; gives where the file is in memory
async function brought(repository, commit, names) {
  for (let cut = 1; cut < names.length; cut++) { // a branch may have a `/` in its name
    const version = commit || encoded(names.slice(0, cut).join('/')), top = `/repository/${repository}/${version}/`, file = names.slice(cut).join('/');
    let app = null;
    await bring(repository, version, version, '', top, (one, all) => { // of its app: the nearest folder with a package.txt
      if (app === null && all.some(([other]) => other === file)) {
        const above = names.slice(cut, -1);
        while (above.length && !all.some(([other]) => other === [...above, 'package.txt'].join('/'))) above.pop();
        app = above.map(part => part + '/').join('');
      }
      return app !== null && one.startsWith(app);
    }).catch(missed);
    if (app === null) continue;
    await Promise.all((files.get(`${top}${app}package.sum`) || '').split('\n').map(chapter));
    return top + file;
  }
  throw new Error(`GitHub does not list ${names.join('/')}`);
}

let shown = null; // { place, lines: [text], colors }: the file of the page
function paint() {
  if (!document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets.push(sheet); // the page may have put its own in place of all
  const ranges = new Map();
  for (const line of shown ? document.querySelectorAll('[id^="LC"]') : []) {
    const n = Number(line.id.slice(2)) - 1;
    if (line.textContent.replace(/\n$/, '') !== shown.lines[n]) continue;
    const letters = document.createTreeWalker(line, NodeFilter.SHOW_TEXT), parts = [];
    for (let from = 0; letters.nextNode(); from += letters.currentNode.length) parts.push([letters.currentNode, from]);
    for (const [start, end, color] of shown.colors[n]) for (const [node, from] of parts) {
      const a = Math.max(start - from, 0), b = Math.min(end - from, node.length);
      if (a < b) { const range = new StaticRange({ startContainer: node, startOffset: a, endContainer: node, endOffset: b }); ranges.has(color) ? ranges.get(color).push(range) : ranges.set(color, [range]); }
    }
  }
  for (const color of Object.keys(palette.light)) CSS.highlights.set('def-phrase-' + color, new Highlight(...(ranges.get(color) || [])));
}

async function look() {
  const place = /^\/[^/]+\/[^/]+\/blob\/.+\.def$/.test(location.pathname) && location.pathname;
  if (shown?.place === place || !place && !shown) return;
  shown = place && { place, lines: [], colors: [] };
  if (!place) return paint();
  const [, owner, name, , ...names] = place.split('/').map(decodeURIComponent), repository = `${owner}/${name}`;
  const show = (lines, colors) => { if (shown?.place === place) shown = { place, lines, colors }, style(), paint(); };
  // its text, or, of a repository that is not public, the lines that are on the page
  const text = await got(`https://raw.githubusercontent.com/${repository}/${encoded(names.join('/'))}`, 'text')
    .catch(() => [...document.querySelectorAll('[id^="LC"]')].map(line => line.textContent.replace(/\n$/, '')).join('\n'));
  const lines = text.split(/\r?\n/), alone = `/alone/${names.at(-1)}`;
  files.set(alone, text);
  show(lines, colorsOf(alone)); // what the grammar knows, until its words are here
  const commit = /"currentOid":"([0-9a-f]{40})"/.exec(await got(location.origin + place, 'text').catch(() => ''))?.[1];
  const file = await brought(repository, commit, names);
  files.set(file, text);
  show(lines, colorsOf(file));
}

// the palette for the page as it is, light or dark
const sheet = new CSSStyleSheet();
function style() {
  const [r, g, b, seen = 1] = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g).map(Number);
  const dark = seen ? r + g + b < 384 : matchMedia('(prefers-color-scheme: dark)').matches;
  sheet.replaceSync(Object.entries(palette[dark ? 'dark' : 'light']).map(([name, color]) => `::highlight(def-phrase-${name}) { color: ${color}; }`).join('\n'));
}

// GitHub changes its page in place: another file, or the lines that scrolling brings
let soon = false;
const changed = () => {
  if (soon) return;
  soon = true;
  setTimeout(() => { soon = false; look().catch(error => console.warn('def-phrase:', error.message)); if (shown?.lines.length) paint(); }, 100);
};
new MutationObserver(changed).observe(document.body, { childList: true, subtree: true });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => shown && style());
changed();
