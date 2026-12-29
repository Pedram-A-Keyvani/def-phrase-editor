// Format Document: a .def file as it reads best. It changes how the file looks, never what a sentence means.
//
// - A sentence starts with a capital, but beside a `:` or a `;`, and one space is between two.
// - `,` has a space after it, a bracket none inside it, and a sign its phrases have (`A + B`) one on each side.
// - Four spaces a level, whatever they were.
// - A line wider than WIDTH breaks after a sentence, else after a rule or a `:`, else before a word that holds
//   it together (`when`), else after a word.
// - One empty line at most: over a word and over `resources`, and none under what opens a block.
//
// A comment, C and what a library declares stay as they are written. A body in another language moves as a whole
// under its word, or is formatted by that language's formatter (formatTextWith).
'use strict';
const lib = require('./lib');

const WIDTH = 100, LEVEL = 4;
const STARTS = /^(?:[A-Z][a-z]|A )/; // how a sentence starts

function formatText(text, languages = new Set(), library) {
  const { rest, words } = wordsApart(text, languages);
  return wordsBack(render(formatParts(rest, languages, library), new Map()), words.map(word => formatText(word, languages, library)));
}

// TEXT without the words written inside others, a sentence in the place of each: { rest, words: the text of each, as at the margin }.
// Each is formatted as a file of its own is, and goes back where it was.
const STAND_IN = n => `Word-inside-${n}.`;
function wordsApart(text, languages) {
  const lines = text.split(/\r?\n/), words = [], rest = [];
  let next = 0;
  for (const { from, end, indent } of lib.wordsInside(lines, lib.commentsOf(lines), languages)) {
    rest.push(...lines.slice(next, from), lines[from].slice(0, indent) + STAND_IN(words.length));
    words.push(lines.slice(from, end).map(line => line.slice(Math.min(indent, lead(line).length))).join('\n'));
    next = end;
  }
  return { rest: [...rest, ...lines.slice(next)].join('\n'), words };
}
const wordsBack = (text, words) => words.reduce((whole, word, n) => whole.replace(new RegExp(`^( *)${STAND_IN(n).replace('.', '\\.')}$`, 'm'),
  (line, by) => word.trimEnd().split('\n').map(l => (l ? by + l : l)).join('\n')), text);

// The same, with each body in another language given to formatBody(language, text, indent),
// which returns its formatted text (from column 0), or null to keep it as it is.
async function formatTextWith(text, languages, library, formatBody) {
  const { rest, words } = wordsApart(text, languages);
  const parts = formatParts(rest, languages, library);
  const formatted = new Map();
  for (const [i, part] of parts.entries()) {
    if (!part.body) continue;
    try {
      const done = await formatBody(part.language, bodyText(part), part.indent);
      if (typeof done === 'string' && done.trim()) formatted.set(i, done);
    } catch {} // a formatter that fails leaves its body as it was
  }
  return wordsBack(render(parts, formatted), await Promise.all(words.map(word => formatTextWith(word, languages, library, formatBody))));
}

// ---- a sentence

// The signs the phrases of INDEXES have between two places, with a space on each side (`A + B`), and the words
// and the names that have one inside (`km/h`): { between, inside, indexes }. `-` is in many names, so it is left as it is written.
function libraryOf(indexes) {
  const between = new Set(), inside = new Set();
  for (const index of indexes) for (const def of index.defs) {
    const words = String(def.readable || '').split(/\s+/);
    words.forEach((word, n) => {
      if (n && n < words.length - 1 && SIGNS_ONLY.test(word)) between.add(word);
      else if (/[\p{L}\p{N}]/u.test(word) && RUN_OF_SIGNS.test(word)) inside.add(word);
    });
  }
  for (const name of lib.variableNames(indexes)) if (RUN_OF_SIGNS.test(name)) inside.add(name);
  return { between, inside, indexes };
}
const SIGN = '[^\\p{L}\\p{N}\\s"\'()\\[\\]{}.,:;?_\\u0001-]';
const SIGNS_ONLY = new RegExp(`^${SIGN}+$`, 'u'), RUN_OF_SIGNS = new RegExp(SIGN, 'u');
const SIGN_BETWEEN = new RegExp(`(?<=[\\p{L}\\p{N}\\u0001)\\]]) ?(${SIGN}+) ?(?=[\\p{L}\\p{N}\\u0001(\\[-])`, 'gu');

// TEXT with each of its texts in quotes as one letter while CHANGE works on the rest
function outsideTexts(text, change) {
  const texts = [];
  const rest = text.replace(/"[^"]*"/g, said => { texts.push(said); return '\u0001'; });
  if (rest.includes('"')) return text; // a text that does not end
  return change(rest).replace(/\u0001/g, () => texts.shift());
}

// The spaces of a line of sentences
const spaced = (line, library, names) => outsideTexts(line, rest => rest
  .replace(/\s+/g, ' ')
  .replace(/ ?, ?/g, ', ').replace(/, $/, ',')
  .replace(/([([{]) /g, '$1').replace(/ ([)\]}])/g, '$1')
  .replace(/([?:;]|(?<=[\p{N}\u0001)\]])\.)(?=[\p{L}\u0001])/gu, (sign, _, at, all) => (inBrackets(all, at) ? sign : sign + ' '))
  .replace(/ ([.?:;])(?= |$)/g, '$1')
  .replace(/\S+/g, word => (names.some(name => word.replace(/^[([]+/, '').startsWith(name)) || library && library.inside.has(word.replace(/[.?:;,]$/, '')) ? word.replace(/./gu, c => (RUN_OF_SIGNS.test(c) ? '\u0002' + c : c)) : word))
  .replace(SIGN_BETWEEN, (m, sign) => (library && library.between.has(sign) ? ` ${sign} ` : m))
  .replace(/\u0002/g, ''));
function inBrackets(text, at) {
  let depth = 0;
  for (let i = 0; i < at; i++) depth += '([{'.includes(text[i]) ? 1 : ')]}'.includes(text[i]) ? -1 : 0;
  return depth > 0;
}

// The sentences of LINE as [{ text, sign }], each with its first letter as it is after the one before it. OVER: the sign of
// the line before it, which has none when its sentence goes on here. HEADER: the word they are in, whose place `A` stays a place.
function sentences(line, over, header) {
  const place = /(?:^|\s)A(?=\s|$)/.test(header || '');
  let before = over || ',';
  return lib.sentencesIn(line).map(({ from, text, end }) => {
    const said = line.slice(from, from + text.length).trim(), sign = text.slice(end).trim();
    const starts = '.?'.includes(before);
    let out = said;
    if (before !== ',' && !(place && /^[Aa]\s/.test(said))) {
      if (starts) out = said.replace(/^(?:[a-z](?=[a-z])|a(?=\s+[\p{Ll}]))/u, first => first.toUpperCase());
      else out = said.replace(/^(?:[A-Z](?=[a-z])|A(?=\s+[\p{Ll}]))/, first => first.toLowerCase());
    }
    before = sign || ',';
    return { text: out, sign };
  });
}

// ---- a line

// SAID as lines at LEVEL, none wider than WIDTH where it can break. PINNED: its last sentence goes on after it, in the next
// line or with the lines under it, so that one stays at this level.
function laidOut(said, level, pinned, library) {
  const lead = ' '.repeat(level * LEVEL), fits = text => [...lead, ...text].length <= WIDTH;
  const all = said.map(s => s.text).join(' ');
  if (fits(all)) return [lead + all];
  const whole = []; // each sentence, with what is beside its `:` or `?` and its rules
  let goesOn = false;
  for (const one of said) {
    if (goesOn) whole.at(-1).push(one); else whole.push([one]);
    goesOn = one.sign && one.sign !== '.';
  }
  const lines = [];
  let line = '';
  const put = text => {
    if (line && fits(`${line} ${text}`)) { line += ' ' + text; return; }
    if (line) lines.push(lead + line);
    line = text;
  };
  whole.forEach((parts, n) => {
    const text = parts.map(p => p.text).join(' ');
    if (fits(text)) return put(text);
    if (line) lines.push(lead + line), line = '';
    const last = n === whole.length - 1;
    if (parts.length > 1 && parts[0].sign !== ';' && !(last && pinned)) { // what is beside it goes under it
      const rest = parts.slice(1);
      if (parts[0].sign === '?') rest[0] = sentences(rest[0].text, '.', null)[0] || rest[0];
      else rest[0] = { ...rest[0], text: rest[0].text.replace(/^[a-z](?=[a-z])/, first => first.toUpperCase()) };
      lines.push(...broken(parts[0].text, lead, library), ...laidOut(rest, level + 1, false, library));
    } else if (parts[0].sign === ';') for (const rule of parts) lines.push(...broken(rule.text, lead, library));
    else lines.push(...broken(text, lead, library));
  });
  if (line) lines.push(lead + line);
  return lines;
}

// One sentence as lines. The next line goes on with it, so it does not start as a sentence does, with a capital.
function broken(text, lead, library) {
  const out = [], size = WIDTH - lead.length;
  let from = 0, places = null;
  while ([...text.slice(from)].length > size) {
    places = places || placesIn(text, library);
    const here = places.filter(p => p.at > from && p.at - from <= size);
    const cut = here.filter(p => p.at - from > size / 3).sort((a, b) => a.depth - b.depth || a.rank - b.rank || b.at - a.at)[0] || places.find(p => p.at - from > size); // else after the text that is wider
    if (!cut) break;
    out.push(lead + text.slice(from, cut.at));
    from = cut.at + 1;
  }
  return [...out, lead + text.slice(from)];
}
// Where a sentence can break, at the spaces outside its texts, best the outermost: before a word that holds it together
// (`when`, `and`), after a comma, before the words of a phrase, or else anywhere
function placesIn(text, library) {
  const places = [], indexes = library ? library.indexes : [];
  const holds = new Set(lib.syntaxOn(text, indexes).filter(([, , steers]) => steers).map(([start]) => start)), starts = new Set(lib.allPhrases(text, indexes).map(p => p.start));
  let depth = 0, inText = false;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') inText = !inText;
    if (inText) continue;
    depth += '([{'.includes(text[i]) ? 1 : ')]}'.includes(text[i]) ? -1 : 0;
    if (text[i] !== ' ' || STARTS.test(text.slice(i + 1))) continue;
    places.push({ at: i, depth, rank: holds.has(i + 1) ? 0 : text[i - 1] === ',' ? 1 : starts.has(i + 1) ? 2 : 3 });
  }
  return places;
}

// ---- a file

// The word that starts on LINE: { language, … }, or null
const wordOn = (line, languages) => (lib.ENTRY_LINE.test(line) ? null : lib.parseDefinitionLine(line, languages));
const lead = line => line.slice(0, line.length - line.trimStart().length);
const width = line => [...lead(line)].reduce((n, c) => n + (c === '\t' ? LEVEL : 1), 0);

// The level of each line of sentences: line -> level. A line whose indentation matches none over it has no level, nor has the
// rest of its block: the compiler says what is wrong with it.
function levelsOf(lines, comments, languages) {
  const levels = new Map(), word = line => { const d = wordOn(line, languages); return d && d.language === 'def'; };
  for (let n = 0; n < lines.length;) {
    let end = n + 1;
    while (end < lines.length && (!lines[end].trim() || /^\s/.test(lines[end]) || comments.has(end))) end++;
    const block = [];
    for (let k = n + 1; k < end; k++) if (lines[k].trim() && !comments.has(k)) block.push(k);
    if (!comments.has(n) && lines[n].trim()) levels.set(n, 0);
    let stack = [0];
    if (block.length && word(lines[n])) { // what is said of the word is further in than its body
      const least = Math.min(...block.map(k => width(lines[k])));
      while (block.length && width(lines[block[0]]) > least) levels.set(block.shift(), 2);
      stack = [0, least];
    }
    for (const k of block) {
      const w = width(lines[k]);
      const back = w < stack.at(-1);
      while (w < stack.at(-1)) stack.pop();
      if (w > stack.at(-1) && back) { block.forEach(b => levels.delete(b)); break; }
      if (w > stack.at(-1)) stack.push(w);
      levels.set(k, stack.length - 1);
    }
    n = end;
  }
  return levels;
}

// A file as parts: { line } (already formatted), or { body, language, indent } (a body in
// another language, its lines as they are).
function formatParts(text, languages, library) {
  const lines = text.split(/\r?\n/).map(line => line.trimEnd());
  const parts = [], comments = lib.commentsOf(lines), { titled } = lib.titledIn(lines, comments, languages), levels = levelsOf(lines, comments, languages);
  const { own, names: resources } = lib.resourcesIn(lines, comments);
  const names = [...new Set(resources.filter(r => r.name.includes('/')).map(r => r.name.replace(/\/.*/, '/')))]; // `lib/math` is a name in a sentence too
  const next = n => { while (++n < lines.length && (!lines[n] || comments.has(n))); return n; };
  const put = line => parts.push({ line });
  // an empty line over what starts at the margin, after what is not at it
  const apart = () => { if (parts.length && (parts.at(-1).body || /^\s/.test(parts.at(-1).line))) put(''); };
  let body = null; // the one being read
  let kind = 'said', language = null, header = null; // what the block is: sentences, a word of them, a body in LANGUAGE, or lines kept as written
  let over = '.'; // the sign of the line before
  for (const [n, line] of lines.entries()) {
    const indented = /^\s/.test(line);
    if (body) {
      if ((!line || indented) && !titled.has(n)) { body.body.push(line); continue; }
      parts.push(body);
      body = null;
    }
    if (!line) {
      const under = next(n);
      const opens = !comments.has(n + 1) && under < lines.length && levels.get(under) > (levels.get(previous(lines, comments, n)) ?? 99);
      if (!opens && !(own.has(under) && own.has(previous(lines, comments, n)))) put('');
      over = '.';
      continue;
    }
    if (comments.has(n)) { // a comment is as it is written, at the indentation of what is under it, its marks as wide as its widest line
      const marks = comments.get(n), at = lead(lines[marks]), under = next(marks);
      if (!indented && comments.get(n - 1) !== marks) kind = 'said', header = null, apart();
      const by = under < lines.length && levels.has(under) && width(lines[under]) === width(lines[marks]) ? levels.get(under) * LEVEL - width(lines[marks]) : 0;
      const shown = marks === n && lib.MARKS.test(line) ? fittedMarks(lines, comments, n, at) : line;
      put(by ? ' '.repeat(Math.max(0, width(line) + by)) + shown.trimStart() : shown);
      over = '.';
      continue;
    }
    const content = line.trim();
    if (indented && kind === 'body' && !titled.has(n)) { body = { body: [line], language, indent: LEVEL }; continue; }
    if (indented && (kind === 'kept' || kind === 'body')) { put(line); continue; }
    if (!indented) {
      const parsed = wordOn(content, languages);
      language = parsed && parsed.language, header = parsed && content;
      kind = !parsed ? lib.ENTRY_LINE.test(content) ? 'kept' : 'said' : language === 'def' ? 'said' : lib.inC(languages, language) ? 'kept' : 'body';
      if (parsed || kind === 'kept' || own.has(n)) {
        const short = parsed && lines[n - 1] && n > 1 && /^\S/.test(lines[n - 2]); // under a word of one line, as `def one` and `def two`
        if (own.has(n) && parts.length && parts.at(-1).line !== '' && !comments.has(n - 1)) put(''); else if (!short) apart();
        put(parsed ? outsideTexts(content, rest => rest.replace(/\s+/g, ' ')) : content);
        over = '.';
        continue;
      }
      if (!/[.?:;]$/.test(content) && /^\s/.test(lines[n + 1] || '') && !comments.has(n + 1)) { apart(); put(content); kind = 'kept'; continue; } // `shared c`
      if (parts.length && header === null && defOver(lines, comments, n, languages)) apart();
    }
    if (own.has(n)) { put(' '.repeat(LEVEL * (levels.get(n) || 1)) + content.replace(/\s+/g, ' ')); continue; }
    if (lib.isNoSentence(content)) { put(line); continue; }
    if (over !== '.' && over !== ';' && (width(lines[n - 1]) !== width(line) || STARTS.test(content))) over = '.'; // another sentence
    const said = sentences(spaced(content, library, names), over, header);
    over = said.at(-1).sign;
    const under = n + 1 < lines.length && lines[next(n)] && width(lines[next(n)]) > width(line);
    if (!levels.has(n)) put(' '.repeat(width(line)) + said.map(s => s.text).join(' '));
    else laidOut(said, levels.get(n), !'.?:'.includes(over || ',') || under, library).forEach(put);
  }
  if (body) parts.push(body);
  return parts;
}
const previous = (lines, comments, n) => { while (--n >= 0 && (!lines[n] || comments.has(n))); return n; };
// whether what is over line N, at the margin, is a word with its body
function defOver(lines, comments, n, languages) {
  let at = n - 1;
  while (at >= 0 && (/^\s/.test(lines[at]) || !lines[at])) at--;
  return at >= 0 && at < n - 1 && !comments.has(at) && Boolean(wordOn(lines[at], languages));
}

// The line of marks at line MARKS of LINES, at its indent LEAD, as wide as the widest line of its comment
// over it, and three marks at least.
function fittedMarks(lines, comments, marks, lead) {
  let widest = 3;
  for (let n = marks - 1; n >= 0 && comments.get(n) === marks; n--) widest = Math.max(widest, [...lines[n].slice(lead.length).trimEnd()].length);
  return lead + lines[marks].trim()[0].repeat(widest);
}

// A body's own text: its lines without their common indentation (tabs as spaces).
function bodyText(part) {
  const expand = line => line.replace(/^\s+/, lead => lead.replace(/\t/g, ' '.repeat(part.indent)));
  const lines = part.body.map(expand);
  const filled = lines.filter(l => l.trim());
  const least = Math.min(...filled.map(l => l.length - l.trimStart().length));
  return lines.map(l => (l.trim() ? l.slice(least) : '')).join('\n').replace(/\n+$/, '') + '\n';
}

function render(parts, formatted) {
  const out = [];
  for (const [i, part] of parts.entries()) {
    if (!part.body) {
      if (part.line === '' && (!out.length || out[out.length - 1] === '')) continue;
      out.push(part.line);
      continue;
    }
    const text = formatted.has(i) ? formatted.get(i) : bodyText(part);
    let empty = false;
    for (const line of text.replace(/\s+$/, '').split('\n')) {
      if (!line.trim()) { empty = true; continue; }
      if (empty && out[out.length - 1] !== '') out.push('');
      empty = false;
      out.push(' '.repeat(part.indent) + line.replace(/\s+$/, ''));
    }
    // the empty lines after a body, before the next line
    if (part.body.length && !part.body[part.body.length - 1].trim()) out.push('');
  }
  while (out.length && out[out.length - 1] === '') out.pop();
  while (out.length && out[0] === '') out.shift();
  return out.join('\n') + '\n';
}

module.exports = { formatText, formatTextWith, libraryOf };
