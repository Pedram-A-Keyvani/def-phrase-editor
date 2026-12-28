// What the editor says about the parts of a library file that are not phrases: `resources`, the
// brackets and arguments of a definition, entry lines, and the C of a body.
'use strict';
const fs = require('fs');
const path = require('path');
const lib = require('./lib');

const NAME = /[A-Za-z_][A-Za-z_0-9]*|\d+(?:\.\d+)?/g;
const ARGUMENT = /^(A\d*|[A-Z][A-Z0-9_]+|[B-Z])$/;
// `counted def phrase` (a word in front), `machine[flags] phrase`
const HEADER = /^((?:[a-z]\w*\s+)*?)(def|machine)(\[(?:[^\[\]]|\[[^\]]*\])*\])?\s+(.+?)\s*$/;

const HOOKS = {
  define: 'runs when a word is made with this entry, before its phrase is read. A language first, then its flags. A statement with it is a flag: it is said of a word, under the title of the flags or in brackets.',
  body: 'runs when the lines below a word are known. Only a language has it.',
  line: 'runs when a line that is this statement is read. Only a statement has it.',
};
// What a def-phrase hook can say of the word it makes (`hook define WORD`) or of a statement's line
// (`hook line LINE`): `WORD["FACT"] is VALUE`, as def-phrase's KERNEL.md has it.
const FACTS = {
  'has its name': 'a place that takes the name of a variable, not a value, and the variable gets what the word gives (`give weight`): `WORD["has its name"] is "NAME"`, as `NAME is set` says.',
  'is its name': 'places whose value is the name written there, as a text (`x of point` gives ITEM the text "x"): `add "NAMES" to WORD["is its name"]`, as `ITEM is taken as written` says.',
  indented: 'places that take the lines indented under the line, which the word\'s C puts where they run: `add "NAMES" to WORD["indented"]`, as `BODY is under it` says.',
  later: 'places worked out where the word\'s C uses them, not before it runs: a question (`given bool`), a step (`given nothing`), a value it gives with `GIVE(PLACE)`, or a line it runs with `TRY(PLACE)`, which is true when nothing went wrong.',
  decides: 'the question that picks the first later place (true) or the second (false). When its answer is known while compiling, only that place is written.',
  'is the result': 'true: under the `Proofs:` of a def, the word is what that def gives, as `is what a def gives` says.',
  ends: 'true: the word\'s C may end the word it is in with `END(PLACE)`, which then gives that place\'s value.',
  reads: 'who reads the lines below the header: a language with `hook read`, like `def`; `c` (`given` lines, each with its C, which the kernel reads); or `nothing`.',
  literal: 'words that are part of the phrase as written, not places (a word in capitals is otherwise a place): `add "NAMES" to WORD["literal"]`.',
  'left out': 'a place a line may leave out, and what it is then: `WORD["left out"] is "REST is 0"`, as `REST is 0 when left out` says.',
  'one for each': 'the line once for each item, with NAMES written as that item: `"NAMES in [a b, c d]"`, as `for each ...` says.',
  'shared c': 'true: the lines below the statement are C that every word of the library shares.',
  'hook c': 'true: the lines below the statement are C that the hooks of this file share.',
  'runs first': 'a name: the lines below the statement start what runs while compiling, in each file that uses this one as its kernel. The name stands for what that file calls the kernel.',
  'runs last': 'a name: the lines below the statement end what runs while compiling, in each file that uses this one as its kernel. The name stands for what that file calls the kernel.',
  prefer: 'def-phrase\'s: the files whose word the lines after this one, at its indent, take where two words are written alike: the first file first.',
  'prefer below': 'def-phrase\'s: the files whose word the lines under this one take where two words are written alike: `from lib/math:`.',
  'prefer within': 'def-phrase\'s: the files whose word a bracket on a line takes where two words are written alike: `(2 + 5 from lib/math)`. Goes with `part`.',
  part: 'def-phrase\'s: the name of `words` that takes the words read in the bracket, for `prefer within`.',
};

function wordUnder(text, column) {
  for (const m of text.matchAll(NAME)) if (m.index <= column && column <= m.index + m[0].length) return { word: m[0], start: m.index, end: m.index + m[0].length };
  return null;
}
const lineOf = (index, n) => `\n\n${path.basename(index.file)}:${n + 1}`;

// The line at no indentation that the line `n` is under (itself when it has none).
function headerAbove(index, n) {
  for (let i = n; i >= 0; i--) {
    const line = index.lines[i];
    if (line.trim() && !/^\s/.test(line) && !index.commentLines.has(i)) return i;
  }
  return -1;
}

// Whether line `n` is C, and what holds it: { kind: 'shared' | 'hook' | 'word', header, given }.
function cAt(index, n) {
  if (!/^\s/.test(index.lines[n])) return null;
  const header = headerAbove(index, n);
  if (header < 0) return null;
  const top = index.lines[header];
  const holds = index.languages.holdsC || new Set();
  if (holds.has(top.trimEnd())) return { kind: 'shared', header };
  const indent = /^\s*/.exec(index.lines[n])[0].length;
  if (indent < 8) return null;
  let over = n - 1;
  while (over > header && !(index.lines[over].trim() && /^\s*/.exec(index.lines[over])[0].length < 8)) over--;
  const opener = index.lines[over].trim();
  if (/^hook\s+(define|body|line)$/.test(opener)) return { kind: 'hook', header };
  const parsed = HEADER.exec(top);
  return parsed && parsed[2] === 'machine' && /^given\b/.test(opener) ? { kind: 'word', header, given: over } : null;
}

// What an `answers` line under a `machine` tells the compiler: the word under the cursor, read
// through a `[for each NAME in ...]` family (`answers SIGN` is `answers +` and `answers -`).
const ANSWERS = {
  kinds: 'true exactly when its argument is one of these kinds; where the compiler knows the kinds, only the part of `X if QUESTION otherwise Y` that is chosen is in the app.',
  and: 'it joins two such questions: true when both are; the compiler answers it when it can answer them.',
  or: 'it joins two such questions: true when either is; the compiler answers it when it can answer them.',
  not: 'it turns such a question: true when it is false.',
  '+': "for two whole numbers it is C's `+` with a check for overflow. Where both are sure to be small (a number written in the line, or a count that only steps by one), the compiler writes C's own `+` with no check, and GCC can run a loop several bytes at a time.",
  '-': "for two whole numbers it is C's `-` with a check for overflow. Where both are sure to be small (a number written in the line, or a count that only steps by one), the compiler writes C's own `-` with no check, and GCC can run a loop several bytes at a time.",
  ...Object.fromEntries(['*', '/', '%', '<', '<=', '>', '>='].map(sign => [sign, `for two numbers it is C's \`${sign}\`, which the compiler can work out: so it tells that a line under \`Proofs:\` holds.`])),
};
function answersHelp(index, n, line, hit) {
  const said = line.trim().replace(/^answers\s+/, '');
  let top = n;
  while (top > 0 && /^\s/.test(index.lines[top])) top--;
  const header = headerOf(lib.headerLine(index, top), index.languages.flags) || { names: [], items: [] };
  const meant = header.names.includes(said) ? valuesOf(header, said) : [said];
  const one = word => ANSWERS[word] ? `\`answers ${word}\`: ${ANSWERS[word]}` : KINDS_ANSWERED.test(said) ? `\`answers ${said}\`: ${ANSWERS.kinds}` : / to /.test(word) ? `\`answers ${said}\`: it gives every whole number from one of these places to the other, so the compiler knows what a loop goes through.` : null;
  const told = [...new Set(meant.map(one).filter(Boolean))];
  if (hit && hit.word !== 'answers' && told.length) return { markdown: (header.names.includes(said) ? `**${said}** stands for ${meant.map(v => '`' + v + '`').join(', ')}.\n\n` : '') + told.join('\n\n') };
  return { markdown: '**answers**: what the compiler may work out about this word itself. `answers int or float`: a question about the kind of its argument; `answers and`, `or`, `not`: it joins or turns such questions; `answers +` or another sign: for numbers it is that sign of C; `answers FIRST to LAST`: it gives every whole number from one place to the other.' + (told.length ? '\n\n' + told.join('\n\n') : '') };
}
const KINDS_ANSWERED = /^(nothing|bool|int|float|text|list|table)(\s+or\s+(nothing|bool|int|float|text|list|table))*$/;

// The name of a def-phrase hook: the word it makes, or the statement's line.
const hookName = (moment, name) => moment === 'line'
  ? `**${name}**: the line of this statement. \`${name}["shared c"] is true\` or \`${name}["hook c"] is true\` says what the compiler does with it, and \`${name}["runs first"] is "SELF"\` or \`${name}["runs last"] is "SELF"\` that the lines under it start or end what runs while compiling; any other fact is for the language that reads the line.`
  : `**${name}**: the word being made. \`${name}["FACT"] is VALUE\` sets one of its facts: ${Object.keys(FACTS).filter(f => !['shared c', 'hook c', 'runs first', 'runs last', 'prefer', 'prefer below', 'prefer within', 'part'].includes(f)).map(f => '`' + f + '`').join(', ')}.`;

// A fact a def-phrase hook sets: `WORD["reads"] is "def"`, `add "NAMES" to WORD["literal"]`; null elsewhere.
function factAt(index, n, line, column) {
  let over = n - 1;
  const indent = /^\s*/.exec(line)[0].length;
  while (over >= 0 && !(index.lines[over].trim() && /^\s*/.exec(index.lines[over])[0].length < indent)) over--;
  const hook = over >= 0 && /^\s+hook\s+(define|body|line)\s+([A-Z][A-Za-z0-9_]*)\s*$/.exec(index.lines[over]);
  if (!hook) return null;
  for (const m of line.matchAll(new RegExp('\\b' + hook[2] + '\\["([^"]+)"\\]', 'g'))) {
    if (column < m.index || column >= m.index + m[0].length) continue;
    const said = FACTS[m[1]];
    return { markdown: said ? `**${m[1]}**: ${said}` : `**${m[1]}**: not a fact the compiler knows. A hook that sets it runs while compiling, so its file needs the resource \`kernel\`.`, start: m.index, end: m.index + m[0].length };
  }
  if (column >= line.indexOf(hook[2]) && line.slice(column).startsWith(hook[2])) return { markdown: hookName(hook[1], hook[2]) };
  // a name of `words`: what it took is written in its place, in a text too
  let words = over - 1;
  while (words >= 0 && /^\s/.test(index.lines[words]) && !/^\s+words\s/.test(index.lines[words])) words--;
  const taken = words >= 0 && /^\s+words\s+(.+?)\s*$/.exec(index.lines[words]);
  if (!taken) return null;
  for (const m of line.matchAll(/[A-Z][A-Z0-9_]*/g)) {
    if (column < m.index || column >= m.index + m[0].length || m[0] === hook[2] || !taken[1].split(/\s+/).includes(m[0])) continue;
    return { markdown: `**${m[0]}**: what \`${m[0]}\` took in \`words ${taken[1]}\`, written in here, in a text too.`, start: m.index, end: m.index + m[0].length, target: { file: index.file, line: words } };
  }
  return null;
}

// What a definition header says: its phrase, arguments, and `for NAME in [...]` families.
function headerOf(line, flags) {
  const m = HEADER.exec(line);
  if (!m) return null;
  const facts = lib.factsOf((m[3] || '[]').slice(1, -1), flags || []);
  const { names, items } = lib.familyOf(facts) || { names: [], items: [] };
  const fixed = new Set(lib.namesIn(facts, 'literal')), [stableCName] = facts.get('c name') || [null];
  const phrase = m[4];
  return { phrase, names, items, literal: fixed, stableCName, from: line.lastIndexOf(phrase),
    arguments: (phrase.match(NAME) || []).filter(w => ARGUMENT.test(w) && !fixed.has(w) && !names.includes(w)) };
}
const valuesOf = (header, name) => header.items.map(item => item[header.names.indexOf(name)]).filter(Boolean);
const family = (header, name) => `**${name}** stands for ${valuesOf(header, name).map(v => '`' + v + '`').join(', ')}, one word for each, in the phrase and the body.`;

// How a definition is shown where it is used: the phrase as it is written there.
// `pattern` says which one of a `for` family was found. null: not a definition of the C compiler.
function cardOf(index, line, pattern) {
  const header = headerOf(lib.headerLine(index, line) || '', index.languages.flags);
  if (!header) return null;
  const own = text => text.split(/\s+/).filter(word => !/^(A\d*|[A-Z][A-Z0-9_]*)$/.test(word)).join(' ');
  const made = header.items.map(item => header.names.reduce((text, name, i) => text.replace(new RegExp('\\b' + name + '\\b', 'g'), () => item[i] || name), header.phrase));
  return { title: made.find(text => pattern !== undefined && own(text) === own(pattern)) || made[0] || header.phrase };
}

// The declaration of a C name in `lines`: { line, text, comment }.
function cDeclaration(lines, name, from = 0, to = lines.length) {
  const n = '\\b' + name + '\\b';
  const patterns = [
    new RegExp('^\\s*#\\s*define\\s+' + name + '\\b'),
    new RegExp('^\\s*(?:static\\s+|extern\\s+|inline\\s+|_Noreturn\\s+|const\\s+)*[A-Za-z_]\\w*(?:\\s+|\\s*\\*+\\s*)' + name + '\\s*\\('),
    new RegExp('^\\s*typedef\\b.*' + n + '\\s*;'),
    new RegExp('^\\s*\\}\\s*' + name + '\\s*;'),
    new RegExp('^\\s*typedef\\s+struct\\s+' + name + '\\b'),
    new RegExp('^\\s*struct\\s+' + name + '\\s*\\{'),
    new RegExp('^\\s*(?:typedef\\s+)?enum\\s*\\{.*' + n),
    new RegExp('^\\s*(?:static\\s+|extern\\s+|const\\s+)+[\\w ]+?[ *]' + name + '\\s*[;=\\[,]'),
    new RegExp('^extern\\b.*' + n),
  ];
  for (const pattern of patterns) {
    for (let i = from; i < to; i++) {
      // `return f(x)` and `else f(x)` call f; they declare nothing
      if (!pattern.test(lines[i]) || /^\s*(return|else|case|goto|sizeof)\b/.test(lines[i])) continue;
      let start = i;
      if (/^\s*\}/.test(lines[i])) while (start > from && !/\b(typedef|struct)\b/.test(lines[start])) start--;
      const above = [];
      let j = start - 1;
      if (j >= from && /\*\/\s*$/.test(lines[j]) && /^\s*\/?\*/.test(lines[j])) {
        for (; j >= from; j--) { above.unshift(lines[j]); if (/\/\*/.test(lines[j])) break; }
      } else for (; j >= from && /^\s*\/\//.test(lines[j]); j--) above.unshift(lines[j]);
      const trailing = /\/\*.*?\*\/|\/\/.*$/.exec(lines[i]);
      const comment = [...above, trailing ? trailing[0] : ''].join('\n')
        .replace(/\/\*|\*\/|\/\//g, '').split('\n').map(l => l.replace(/^\s*\*?\s*/, '')).join(' ').trim();
      let text = lines[i].replace(/\s*(\/\*.*?\*\/|\/\/.*)\s*$/, '').trim().replace(/\s*\{$/, '');
      if (text.length > 200) text = text.slice(0, 200) + ' …';
      return { line: i, text, comment };
    }
  }
  return null;
}

// The runtime's and the kernel's headers, from the def-phrase folder near the file.
function headersFor(file, folders = []) {
  const roots = [...folders];
  for (const start of [file, ...lib.compilerLibraryFolders(file)]) {
    for (let d = path.dirname(start); ; d = path.dirname(d)) {
      roots.push(path.join(d, 'def-phrase'));
      if (path.dirname(d) === d) break;
    }
  }
  const root = roots.find(r => fs.existsSync(path.join(r, 'runtime', 'dl.h')));
  return root ? { runtime: path.join(root, 'runtime', 'dl.h'), kernel: path.join(root, 'src', 'def-phrase.h') } : {};
}
const linesOf = file => { try { return fs.readFileSync(file, 'utf8').split(/\r?\n/); } catch { return []; } };

// The first comment of a library file, before its first definition.
function libraryHelp(index) {
  for (let n = 0; n < index.lines.length; n++) {
    const marks = index.commentLines.get(n);
    if (marks !== undefined) return lib.commentOver(index.lines, index.commentLines, marks + 1).join('\n').trim();
    if (index.lines[n] && !index.resources.own.has(n)) break;
  }
  return '';
}

// The entries a file declares, each with the comment just above it: `statement prefer`, ...
function entriesOf(index) {
  const found = [];
  for (let n = 0; n < index.lines.length; n++) {
    const m = /^(language|statement|mistake)\s+(.+?)\s*$/.exec(index.lines[n]);
    if (!m) continue;
    const said = lib.commentOver(index.lines, index.commentLines, n);
    found.push({ kind: m[1], name: m[2], help: said.join(' ').trim().split(/(?<=[.:])\s+(?=[A-Z`])/)[0] }); // its first sentence
  }
  return found;
}
// What a file is for, in a few words: its entries, or the first line of its first comment.
function summaryOf(index) {
  const entries = entriesOf(index);
  if (entries.length) return entries.map(e => `\`${e.kind} ${e.name}\`` + (e.help ? `: ${e.help}` : '')).join('\n    ');
  return libraryHelp(index).split('\n')[0];
}

const USE_FORMS = {
  library: '`FILE` under `resources`: the lines of this file are read with the words and entries of FILE. What FILE itself uses does not come with them.',
  name: '`NAME from FILE`: takes the name NAME of FILE, one it shares. It brings no words.',
  renamed: '`NAME as OTHER from FILE`: takes the name NAME of FILE, one it shares, called OTHER here. It brings no words.',
  kernel: '`kernel` under `resources`: this file reaches the kernel as `kernel[...]`. It is for this file only.',
  kernelAs: '`kernel as NAME`: this file reaches the kernel as `NAME[...]`. It is for this file only.',
};

function resourceLine(index, n, hit, all) {
  const line = index.lines[n].replace(/\s*\/\/.*$/, '');
  const renamed = /^\s+(\S+)\s+as\s+(\S+)\s+from\s+(\S+)\s*$/.exec(line);
  const taken = /^\s+(\S+)\s+from\s+(\S+)\s*$/.exec(line);
  const kernel = /^\s+(?:\S+\/)?kernel(?:\s+as\s+(\w+))?\s*$/.exec(line);
  const form = renamed ? 'renamed' : taken ? 'name' : kernel ? (kernel[1] ? 'kernelAs' : 'kernel') : 'library';
  const { word, start } = hit;
  if ((renamed || taken) && (word === 'from' || word === 'as') || kernel && word === 'as') return { markdown: `**${word}**: ${USE_FORMS[form]}` };
  if (kernel) return { markdown: `**${word}**: ${USE_FORMS[form]}` };
  const from = (renamed && renamed[3]) || (taken && taken[2]);
  const library = from || line.trim();
  const files = lib.resolveImports(library, index.file);
  const indexed = f => all.find(i => i.file === f) || lib.indexText(f, linesOf(f).join('\n'));
  const file = files[0] || null;
  const other = file && indexed(file);
  const at = from ? line.lastIndexOf(library) : line.indexOf(library);
  if (files.length > 1 && !from && start >= at && start < at + library.length) /* a folder: each of its files */
    return { start: at, end: at + library.length, target: { file, line: 0 },
      markdown: `**${library}**: the folder ${path.basename(path.dirname(file))}, ${files.length} files.\n\n` +
        files.map(f => { const said = summaryOf(indexed(f)); return `- ${path.basename(f)}` + (said ? `\n    ${said}` : ''); }).join('\n') +
        `\n\n${USE_FORMS.library}` };
  if (other && start >= at && start < at + library.length) {
    const entries = entriesOf(other);
    const help = entries.length ? summaryOf(other) : libraryHelp(other);
    return { start: at, end: at + library.length, target: { file, line: 0 },
      markdown: `**${library}**: the library ${path.basename(file)}.` + (help ? `\n\n${help}` : '') + (from ? '' : `\n\n${USE_FORMS.library}`) };
  }
  const name = (renamed && renamed[1]) || (taken && taken[1]);
  if (name && other) {
    const entries = lib.entriesIn(all), said = l => lib.statementOn(l, entries);
    const declared = other.lines.findIndex((l, i) => !lib.isComment(other, i) && l.includes(name) && said(l)?.name === name);
    const isNew = renamed && word === renamed[2] && start > line.indexOf(' as ');
    return { markdown: (isNew ? `**${word}**: what this file calls \`${name}\` of ${from}.` : `**${word}**: a name of ${from}, which other files may take.`) +
      (declared < 0 ? '' : `\n\n\`${other.lines[declared].trim()}\``), target: declared < 0 ? undefined : { file, line: declared } };
  }
  return null;
}

// What fills the places of the flags in a definition's brackets, as the header says.
function bracket(header, hit, line, column, all) {
  const { word, start } = hit;
  if (header.stableCName === word) return { markdown: cCall(header) };
  if (header.names.includes(word)) return { markdown: family(header, word) };
  if (header.literal.has(word)) return { markdown: `**${word}**: part of the phrase, as \`literal\` says.` };
  return null;
}

// A flag's own words in a definition's brackets (`[ITEM is set]`): what the library's `flag`
// entry it is written as says, in the comment over it. A `for` flag also lists the words it makes.
function flagWordAt(header, line, start, all, flags = lib.headerFlags(line, all.flatMap(i => i.entries || []))) {
  const flag = flags.find(f => f.solid.some(([s, e]) => start >= s && start < e));
  if (!flag) return null;
  const { entry } = flag;
  const owner = all.find(i => i.file === entry.file);
  const said = owner && lib.entryDescription(owner, entry.line);
  let markdown = `**${entry.name}** (flag): ${said || 'declared in ' + entry.file.replace(/^.*\//, '')}`;
  if (header.names.length && flag.dotted.some(([s, e]) => line.slice(s, e) === header.names.join(' '))) {
    const made = header.items.map(item => '`' + header.names.reduce((t, name, i) => t.replace(new RegExp('\\b' + name + '\\b', 'g'), () => item[i] || name), header.phrase) + '`');
    markdown += `\n\nHere it makes ${made.join(', ')}.`;
  }
  const [from, to] = flag.solid.find(([s, e]) => start >= s && start < e);
  return { markdown, target: { file: entry.file, line: entry.line }, start: from, end: to };
}

// How C calls a machine word that has a C name: `dl_letters(TEXT, where)`.
const cCall = (header) => `**${header.stableCName}**: C calls \`${header.phrase}\` as \`${header.stableCName}(${[...header.arguments, 'where'].join(', ')})\`.`;

// A name in the C of a library: an argument, a helper, a machine word's C name, or the runtime's or kernel's.
function cName(index, n, hit, c, all, headers) {
  const { word } = hit;
  const line = index.lines[n];
  const member = /(->|\.)$/.test(line.slice(0, hit.start));
  if (c.kind === 'word' && !member) {
    const header = headerOf(lib.headerLine(index, c.header), index.languages.flags);
    if (header && header.names.includes(word)) return { markdown: family(header, word) };
    if (header && header.arguments.includes(word)) {
      const given = /^\s*given\s+(.*?)(?:,?\s*gives\b|$)/.exec(index.lines[c.given]);
      const kinds = given ? given[1].split(',').map(k => k.trim()) : [];
      const numbered = /^A(\d+)$/.exec(word);
      const kind = kinds[numbered ? Number(numbered[1]) : header.arguments.indexOf(word)];
      return { markdown: `**${word}**: argument of \`${header.phrase}\`${kind && kind !== 'nothing' ? `, here a \`${kind}\`` : ''}.`, target: { file: index.file, line: c.header } };
    }
    if (word === 'where') return { markdown: '**where**: the line of the program that is running, to give to `dl_error`.' };
  }
  if (c.kind === 'hook' && word === 'self' && headers.kernel) {
    const lines = linesOf(headers.kernel);
    const found = cDeclaration(lines, 'Hook');
    return { markdown: '**self**: the `Hook`: what this hook was called for (`self->line`, `self->word`, `self->program`, `self->args`).', target: found && { file: headers.kernel, line: found.line } };
  }
  if (member) {
    if (c.kind !== 'hook' || !headers.kernel) return null;
    const owner = /(\w+)\s*->\s*$/.exec(line.slice(0, hit.start));
    const struct = owner && { self: 'Hook', word: 'Word', program: 'Program', line: 'Line', level: 'Level', global: 'Global', version: 'Version' }[owner[1]];
    if (!struct) return null;
    const lines = linesOf(headers.kernel);
    let end = lines.findIndex(l => new RegExp('^\\}\\s*' + struct + '\\s*;').test(l));
    let start = end;
    while (start > 0 && !/^(typedef\s+)?struct\b/.test(lines[start])) start--;
    if (end < 0) {
      start = lines.findIndex(l => new RegExp('^(typedef\\s+)?struct\\s+' + struct + '\\b.*\\{').test(l));
      end = lines.findIndex((l, i) => i > start && /^\}/.test(l));
    }
    for (let i = start; i >= 0 && i <= end; i++) {
      if (!new RegExp('\\b' + word + '\\b\\s*(,|;|\\[)').test(lines[i].replace(/\/\*.*?\*\//g, ''))) continue;
      const comment = /\/\*\s*(.*?)\s*(\*\/|$)/.exec(lines[i]);
      return { markdown: '```c\n' + lines[i].replace(/\s*\/\*.*$/, '').trim() + '\n```\n\nA field of `' + struct + '`.' + (comment ? ' ' + comment[1] : ''), target: { file: headers.kernel, line: i } };
    }
    return null;
  }
  for (const other of [index, ...all.filter(i => i !== index)]) {
    const at = other.lines.findIndex(l => { const h = /^machine\[/.test(l) && headerOf(l, other.languages.flags); return h && h.stableCName === word; });
    if (at >= 0) return { markdown: cCall(headerOf(other.lines[at], other.languages.flags)), target: { file: other.file, line: at } };
  }
  const places = [];
  if (c.kind === 'word') places.push({ file: index.file, lines: index.lines, from: c.given + 1, to: n + 1 });
  for (const other of [index, ...all.filter(i => i !== index)]) {
    other.lines.forEach((l, i) => {
      if (!(other.languages.holdsC || new Set()).has(l.trimEnd())) return;
      let to = i + 1;
      while (to < other.lines.length && !/^[^\s/]/.test(other.lines[to])) to++;
      places.push({ file: other.file, lines: other.lines, from: i + 1, to });
    });
  }
  for (const file of [headers.runtime, c.kind === 'hook' && headers.kernel].filter(Boolean)) places.push({ file, lines: linesOf(file) });
  for (const place of places) {
    const found = cDeclaration(place.lines, word, place.from, place.to);
    if (found) return { markdown: '```c\n' + found.text + '\n```\n\n' + (found.comment ? found.comment + '\n\n' : '') + `${path.basename(place.file)}:${found.line + 1}`, target: { file: place.file, line: found.line } };
  }
  return null;
}

// The lines of a library that are patterns of their own: their own words are `S`, what fills them
// `D`; `V` is a value, filled too but read by itself.
// a line under `resources`
const RESOURCES = [
  [/^\s+((?:\S+\/)?kernel)(?:\s+(as)\s+(\w+))?\s*$/d, 'SSD'],
  [/^\s+(\S+)\s+(as)\s+(\S+)\s+(from)\s+(\S+)\s*$/d, 'DSDSD'],
  [/^\s+(\S+)\s+(from)\s+(\S+)\s*$/d, 'DSD'],
  [/^\s+(\S+)\s*$/d, 'D'],
];
const LINES = [
  [/^\s+(hook)\s+(define|body|line)\s*$/d, 'SS'],
  [/^\s+(hook)\s+(define|body|line)\s+([A-Z][A-Za-z0-9_]*)\s*$/d, 'SSD'],
  [/^\s+(words)\s+(.+?)\s*$/d, 'SD'],
  [/^(language|statement|mistake)\s+(.+?)\s*$/d, 'SD'],
];

// A line under a title of a def: { header, flag } the flag it is; or { title }
function titledAt(index, n, all) {
  const at = index.titled.get(n);
  if (!at) return null;
  const line = index.lines[n], text = line.trim(), indent = line.length - line.trimStart().length;
  if (at.title) return { title: text, start: indent, end: indent + text.length };
  const spans = found => ({ solid: found.solid.map(([a, b]) => [a - 4 + indent, b - 4 + indent]), dotted: found.dotted.map(([a, b]) => [a - 4 + indent, b - 4 + indent]) });
  if (at.part === 'flags') {
    const flag = lib.headerFlags(`def[${text}]`, all.flatMap(i => i.entries || []))[0];
    return { header: at.header, flag: flag && { ...flag, ...spans(flag) } };
  }
  return { header: at.header };
}

// The pattern that the place under the cursor is part of: { solid, dotted }, or null.
function shapeAt(index, n, column, all = [index]) {
  const line = index.lines[n];
  if (line === undefined || lib.isComment(index, n) || cAt(index, n)) return null;
  const on = ([start, end]) => start <= column && column < end;
  const shape = (parts, values = []) => parts.solid.some(on) || parts.dotted.some(span => !values.includes(span) && on(span)) ? parts : null;
  const titled = titledAt(index, n, all);
  if (titled) return titled.flag ? shape(titled.flag) : null;
  // what follows `words` is a pattern inside the pattern: `for NAMES in ITEMS`, filled by NAMES and ITEMS
  const taken = /^(\s+words\s+)(.+?)\s*$/.exec(line);
  if (taken && column >= taken[1].length) {
    const inner = { solid: [], dotted: [] };
    for (const m of taken[2].matchAll(/\S+/g)) {
      const from = taken[1].length + m.index;
      inner[ARGUMENT.test(m[0]) ? 'dotted' : 'solid'].push([from, from + m[0].length]);
    }
    return shape(inner);
  }
  for (const [pattern, roles] of index.resources.own.has(n) ? RESOURCES : LINES) {
    const m = pattern.exec(line);
    if (!m) continue;
    const parts = { solid: [], dotted: [] }, values = [];
    [...roles].forEach((role, i) => {
      const span = m.indices[i + 1];
      if (!span) return;
      parts[role === 'S' ? 'solid' : 'dotted'].push(span);
      if (role === 'V') values.push(span);
    });
    return shape(parts, values);
  }
  const statement = lib.statementOn(line, lib.entriesIn(all));
  if (statement) return shape(statement);
  const words = (from, to, which) => [...line.slice(from, to).matchAll(/[^\s,\[\]()]+/g)].map(m => ({ word: m[0], span: [from + m.index, from + m.index + m[0].length], solid: which(m[0]) }));
  const split = list => ({ solid: list.filter(w => w.solid).map(w => w.span), dotted: list.filter(w => !w.solid).map(w => w.span) });
  const given = /^\s+(given|answers)\b/.exec(line);
  if (given) return shape(split(words(0, line.length, w => ['given', 'gives', 'or', 'answers'].includes(w))));
  const header = headerOf(line, index.languages.flags);
  if (!header) return null;
  // each flag in the brackets is the pattern of the library's `flag` entry it is written as
  const open = line.indexOf('[');
  if (open >= 0 && column > open && column < header.from) {
    const flag = lib.headerFlags(line, all.flatMap(i => i.entries || [])).find(f => column >= f.start && column < f.end);
    return flag ? shape(flag) : null;
  }
  // the phrase being defined: on one of its arguments (its own words are looked up as a phrase)
  if (column < header.from) return null;
  const phrase = split(words(header.from, line.length, w => !header.arguments.includes(w) && !header.names.includes(w)));
  return phrase.dotted.some(on) ? phrase : null;
}

// What is under the cursor: { markdown, start, end, target?, solid, dotted }, or { c: true } for
// C with nothing to say, or null to leave it to the phrase and variable lookup.
function explainAt(index, n, column, all, headers = {}) {
  const found = wordsAt(index, n, column, all, headers);
  const shape = found && !found.c && shapeAt(index, n, column, all);
  return shape ? { ...found, ...shape } : found;
}

function wordsAt(index, n, column, all, headers) {
  const line = index.lines[n];
  if (line === undefined || lib.isComment(index, n)) return null;
  const hit = wordUnder(line, column);
  const c = cAt(index, n);
  const comment = line.search(/\/\/|\/\*/);
  // (a quote in a C character, '"', opens nothing)
  const quoted = (line.slice(0, column).replace(/'(\\.|[^'\\])'/g, '').match(/(?<!\\)"/g) || []).length % 2 === 1;
  const answer = (found, from = hit, dotted = false) => {
    if (!found) return null;
    const start = found.start !== undefined ? found.start : from.start;
    const end = found.end !== undefined ? found.end : from.end;
    return { ...found, start, end, solid: dotted ? [] : [[start, end]], dotted: dotted ? [[start, end]] : [] };
  };
  if (c) return hit && !quoted && !(comment >= 0 && column >= comment) && answer(cName(index, n, hit, c, all, headers)) || { c: true };
  const sign = /^(\s+answers\s+)([-+*/%]|[<>]=?)\s*$/.exec(line);
  if (sign && column >= sign[1].length && column <= sign[1].length + sign[2].length)
    return answer({ ...answersHelp(index, n, line, { word: sign[2] }), start: sign[1].length, end: sign[1].length + sign[2].length }, { start: sign[1].length, end: sign[1].length + sign[2].length });
  if (!hit || comment >= 0 && column >= comment) return null;
  const titled = titledAt(index, n, all);
  if (titled) {
    if (titled.title) { // a statement of a library: the comment over it says what it is
      const owner = all.find(i => (i.entries || []).some(e => e.kind === 'statement' && e.name === titled.title));
      const entry = owner && owner.entries.find(e => e.kind === 'statement' && e.name === titled.title);
      return entry ? answer({ markdown: `**${titled.title}** ${lib.entryDescription(owner, entry.line)}`, target: { file: owner.file, line: entry.line }, start: titled.start, end: titled.end }) : null;
    }
    const header = headerOf(lib.headerLine(index, titled.header), index.languages.flags);
    if (header && header.arguments.includes(hit.word)) return answer({ markdown: `**${hit.word}**: argument of \`${header.phrase}\`.`, target: { file: index.file, line: titled.header } }, hit, true);
    if (header && header.names.includes(hit.word)) return answer({ markdown: family(header, hit.word) }, hit, true);
    return titled.flag && header ? answer(flagWordAt(header, index.lines[n], hit.start, all, [titled.flag])) : null;
  }
  const fact = /^\s/.test(line) && factAt(index, n, line, column);
  if (fact) return answer(fact, hit);
  if (quoted) return null;
  const { word, start } = hit;

  if (index.resources.own.has(n) && /^\s/.test(line)) return answer(resourceLine(index, n, hit, all));

  // `answers ...` under a `machine`: what the compiler may work out about the question
  if (/^\s+answers\s/.test(line)) return answer(answersHelp(index, n, line, hit));
  // the kernel's tables, under the name the file's resource gives it
  const kernel = index.resources.names.map(r => /^(?:\S+\/)?kernel(?:\s+as\s+(\w+))?$/.exec(r.name)).find(Boolean);
  if (kernel && word === (kernel[1] || 'kernel') && line[hit.end] === '[') return answer({ markdown: `**${word}**: the kernel's tables, such as \`${word}["units"]["km"]\`. The name comes from this file's resource \`kernel\`.` });
  const header = headerOf(line, index.languages.flags);
  if (header) {
    if (start < header.from && line.slice(0, start).includes('[')) {
      const flag = flagWordAt(header, line, start, all);
      if (flag) return answer(flag);
      return answer(bracket(header, hit, line, column, all), hit, header.names.includes(word));
    }
    if (start >= header.from) {
      if (header.names.includes(word)) return answer({ markdown: family(header, word) }, hit, true);
      if (header.arguments.includes(word)) return answer({ markdown: `**${word}**: an argument. A word in capitals takes what is written in its place.` }, hit, true);
    }
    return null;
  }
  const indent = /^\s*/.exec(line)[0].length;
  if (indent && /^\s+(words|hook|write|because)\s/.test(line) && /^(language|statement|mistake)\b/.test(index.lines[headerAbove(index, n)] || '')) {
    const on = /^\s+hook\s+(define|body|line)(?:\s+([A-Z][A-Za-z0-9_]*))?\s*$/.exec(line);
    if (on) {
      const named = on[2] && start === line.lastIndexOf(on[2]);
      const said = named ? hookName(on[1], on[2])
        : start === line.indexOf(on[1], indent + 5) ? `**${word}**: ${HOOKS[word][0].toUpperCase()}${HOOKS[word].slice(1)}`
        : on[2] ? `**hook ${on[1]} ${on[2]}**: ${HOOKS[on[1]]} The def-phrase below sets facts the compiler acts on, like \`${on[2]}["has its name"] is "NAME"\`.`
        : `**hook ${on[1]}**: ${HOOKS[on[1]]} The C below runs while compiling, as the body of \`void hook(Hook *self)\`.`;
      return answer({ markdown: said }, hit, named);
    }
    if (word === 'words' && start === indent) return answer({ markdown: '**words**: how this entry is written after its name. Each name in capitals takes the words in its place, and the hooks use it by that name.' });
    if (ARGUMENT.test(word)) return answer({ markdown: `**${word}**: takes the words written in its place, up to the next word of the pattern. A def-phrase hook writes them where it says \`${word}\`; C has them in \`self->args\`.` }, hit, true);
    return answer({ markdown: `**${word}**: written as it is.` });
  }
  if (indent) { // an argument in the body of a word
    const top = headerAbove(index, n);
    const owner = top >= 0 && headerOf(lib.headerLine(index, top), index.languages.flags);
    if (owner && owner.names.includes(word)) return answer({ markdown: family(owner, word) });
    if (owner && owner.arguments.includes(word)) return answer({ markdown: `**${word}**: argument of \`${owner.phrase}\`.`, target: { file: index.file, line: top } });
  }
  return null;
}

module.exports = { explainAt, shapeAt, titledAt, cardOf, headersFor, cAt };
