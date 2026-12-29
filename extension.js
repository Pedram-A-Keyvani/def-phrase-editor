// Ctrl+click and hover in .def files:
// phrases go to (and show) their def, variables to where they get a value, and
// use / template / assets are in names open the file.
'use strict';
const vscode = require('vscode');
const lib = require('./lib');
const format = require('./format');
const help = require('./help');

let log = null;   // the "def-phrase" panel in View > Output

// The text of a document, or of a part of it, with a line end of one letter: a file made on Windows has
// two. VS Code writes every edit with the line ends of the file it goes in.
const textOf = (document, range) => document.getText(range).replace(/\r\n/g, '\n');

// What the compiler says of a saved file: a question and a file -> { answer, output, asked }. Nothing waits for it: an
// answer that comes later colors the file again, and until the next one the last one holds.
const listings = new Map();
let forgetAll = () => {}; // set by activate: files changed
let told = () => {}; // set by activate: an answer is new
// One compiler runs at a time: the first use on a computer makes it ready, and others beside it would each do the same.
let turn = Promise.resolve();
const inTurn = work => { const done = turn.then(work, work); turn = done.catch(() => {}); return done; };
const FIRST_USE = 180000; // the time the first use may take on a slow computer

// Asking loads the file, which runs the C of its libraries' hooks, so only in a trusted workspace.
// Gives what is known now; with WAIT, waits that many milliseconds for more. null: nothing to go by.
async function askCompiler(document, args, parse, wait = 0) {
  const file = document.uri.fsPath, key = args.join(' ') + '\n' + file;
  if (!vscode.workspace.isTrusted || document.languageId !== 'def-phrase') return null;
  if (!listings.has(key)) listings.set(key, { answer: null, output: null, asked: null });
  const known = listings.get(key);
  if (!known.asked && !document.isDirty) {
    const compiler = compilerOf(file);
    if (!compiler) return null;
    const asked = known.asked = inTurn(() => new Promise(done => {
      if (known.asked !== asked) return done(); // asked again since
      require('child_process').execFile(compiler, [args[0], file, ...args.slice(1)], { timeout: FIRST_USE, maxBuffer: 16e6 }, (error, output, errors) => {
        if (error) log.appendLine(`${args[0]} of ${file}: ${errors || error}`);
        else if (known.asked === asked && output !== known.output) {
          known.answer = parse(output), known.output = output;
          told();
        }
        done();
      });
    }));
  }
  if (wait && known.asked && known.waited !== known.asked) { // one that took too long is not waited for again
    known.waited = known.asked;
    let late;
    await Promise.race([known.asked, new Promise(done => { late = setTimeout(done, wait); })]);
    clearTimeout(late);
  }
  return known.answer;
}
// what a compiler says it is, asked once for as long as its file is the same
const versions = new Map();
function versionOf(compiler) {
  let key = compiler;
  try { key += fsNode.statSync(compiler).mtimeMs; } catch { /* a name on the PATH */ }
  if (!versions.has(key)) versions.set(key, inTurn(() => run(compiler, ['--version'], pathNode.dirname(compiler))).then(({ output }) => output || ''));
  return versions.get(key);
}
const askAgain = () => { for (const known of listings.values()) known.asked = null; };
// which words the file sees (else: follow `resources`), and how each of its sentences is read
const seenWords = (document, wait) => askCompiler(document, ['words', '--tabs'], lib.parseWords, wait);
const readLines = (document, wait) => askCompiler(document, ['read'], lib.parseReading, wait);
// whether the lines under `Proofs:` are proved, or checked while running
const seenProofs = document => (document.isDirty ? null : askCompiler(document, ['proofs'], lib.parseProofs, FIRST_USE));
const SOON = 400; // what a hover waits for the compiler
async function readingAt(document, position) {
  return lib.readingAt(await readLines(document, SOON), position.line, document.lineAt(position.line).text, position.character);
}

// What the file sees of ALL, worked out once for what is known
const visibles = new WeakMap(); // indexes -> a file -> { seen, visible, dirty }
async function visibleTo(document, all, wait) {
  const changed = new Set([document, ...vscode.workspace.textDocuments].filter(one => one.isDirty).map(one => one.uri.fsPath)), dirty = [...changed].join('\n');
  const seen = await seenWords(document, wait), of = visibles.get(all) || visibles.set(all, new Map()).get(all), kept = of.get(document.uri.fsPath);
  if (kept && kept.seen === seen && kept.dirty === dirty) return kept.visible;
  let visible = lib.visibleIndexes(document.uri.fsPath, all);
  if (seen) {
    if (!changed.size) lib.rememberMade(made, all, seen);
    visible = lib.keepSeen(all.map(index => lib.withMade(index, made)), visible, seen, changed);
  }
  of.set(document.uri.fsPath, { seen, visible, dirty });
  return visible;
}
const made = new Map(); // the words that lines of the program make, as the compiler told them (lib.rememberMade)

// Hover marks its text with a faint background that is hard to see in dark themes,
// so the hovered use of a def is underlined, spaces included: its fixed words in
// one color, the parts that fill its arguments in another (settings
// "def-phrase.colors.dark.underlineWord" and "def-phrase.colors.dark.underlineArgument", and the light ones).
let underline = null;
let dotted = null; // the argument line
let badges = null; // the ends of the lines under `Proofs:`: `proven`, `not proven` and `taken as true`
let underlined = null; // the editor that has the underline now

function showUnderline(document, solidRanges, dottedRanges = []) {
  clearUnderline();
  const editor = vscode.window.visibleTextEditors.find(e => e.document === document);
  if (!editor) return;
  editor.setDecorations(underline, solidRanges);
  editor.setDecorations(dotted, dottedRanges);
  underlined = editor;
}

function clearUnderline() {
  if (underlined) {
    underlined.setDecorations(underline, []);
    underlined.setDecorations(dotted, []);
  }
  underlined = null;
}

// The files a document is read with (lib.worldOf), by the app they are in: { files: file -> { text, said, index }, languages }
const worlds = new Map();
const read = file => { try { return fsNode.readFileSync(file, 'utf8'); } catch (error) { log.appendLine(`could not read ${file}: ${error}`); return null; } };
const saidOf = languages => JSON.stringify([[...languages], languages.flags.map(flag => [flag.regex.source, flag.facts]), languages.denials, [...languages.holdsC], [...languages.titles]]);
async function indexes(document) {
  const file = document.uri.fsPath, text = document.languageId === 'def-phrase' ? textOf(document) : null;
  const app = lib.appFolder(file);
  let world = worlds.get(app);
  if (!world) worlds.set(app, world = { files: new Map(), stale: true });
  if (world.stale || text !== null && !world.files.has(file)) {
    const files = new Map();
    for (const one of new Set([...lib.worldOf(file).files, ...(text === null ? [] : [file])])) {
      const now = read(one);
      if (now !== null || one === file) files.set(one, { ...world.files.get(one), text: now ?? '' });
    }
    Object.assign(world, { files, stale: false, languages: null, last: null });
    log.appendLine(`${app}: ${files.size} .def files`);
  }
  // the files that are open, as they are now, saved or not
  for (const open of new Set([document, ...vscode.workspace.textDocuments])) {
    const here = open.languageId === 'def-phrase' && world.files.get(open.uri.fsPath), now = here && textOf(open);
    if (!here || here.text === now) continue;
    const speaks = said => /^(?:language|statement)\b|\["languages"\]| → /m.test(said);
    if (speaks(now) || speaks(here.text)) world.languages = null; // it may say how words are written
    here.text = now, world.last = null;
  }
  if (world.last && world.madeThen === made.size) return world.last;
  if (!world.languages) world.languages = lib.languageNames([...world.files.values()].map(one => one.text)), world.said = saidOf(world.languages);
  for (const [name, one] of world.files) if (!one.index || one.index.text !== one.text || one.said !== world.said) {
    one.index = lib.indexText(name, one.text, world.languages);
    one.index.text = one.text, one.said = world.said;
  }
  world.madeThen = made.size;
  return world.last = [...world.files.values()].map(one => lib.withMade(one.index, made));
}

// What is under the mouse: a phrase with its defs, or a variable with its first value.
// In a .def file that is the whole line; in an HTML template of a package, the
// def-phrase inside {{ ... }}.
// Underlines the pattern the cursor is in, when its line is one; else what was looked up.
async function underlineAt(document, position, solid, dotted) {
  const read = await readingAt(document, position);
  const all = document.languageId === 'def-phrase' ? await indexes(document) : [];
  const current = all.find(i => i.file === document.uri.fsPath);
  const shape = current && help.shapeAt(current, position.line, position.character, all);
  const spans = list => list.map(([start, end]) => new vscode.Range(position.line, start, position.line, end));
  const found = shape || (read && read.solid.length ? read : null); // how the compiler reads it
  const words = found && lib.joinedSpans(found.solid, document.lineAt(position.line).text); // its fixed words, one line
  showUnderline(document, found ? spans(words) : solid, found ? spans(found.dotted) : dotted);
}

// What help.js says about the place under the cursor, with the indexes it read; or null.
async function explain(document, position) {
  if (document.languageId !== 'def-phrase') return null;
  const all = await indexes(document);
  const current = all.find(i => i.file === document.uri.fsPath);
  const found = current && help.explainAt(current, position.line, position.character, all, help.headersFor(current.file));
  return found ? { ...found, all } : null;
}

// The entry of a library whose word is there; one that a sentence has as a phrase's word is no flag of a definition (`for each`)
function entryAt(document, position, visible, said) {
  const word = lib.entryWordAt(document.lineAt(position.line).text, position.character, visible, lib.filesNamed(textOf(document), document.uri.fsPath));
  return word && !(word.entry.kind === 'flag' && said && said.phrase) ? word : null;
}

async function lookup(document, position) {
  const line = document.lineAt(position.line).text;
  const text = line;
  const all = await indexes(document);
  const current = all.find(i => i.file === document.uri.fsPath);
  // comments (descriptions and examples) get no hover, underline or Ctrl+click
  if (current && lib.isComment(current, position.line)) return null;
  if (current && current.htmlLines.has(position.line)) {
    // in a view's HTML: {name}, def="name"
    const reference = lib.htmlReferenceAt(line, position.character);
    if (!reference) return null;
    const targets = lib.resolveHtmlReference(reference, document.uri.fsPath, all);
    if (!targets.length && reference.kind !== 'field') return null;
    const where = new vscode.Range(position.line, reference.start, position.line, reference.end);
    return { all, html: reference, targets, range: where, solid: [where], dotted: [] };
  }
  if (current && current.bodyLines.has(position.line)) return null;

  const range = (start, end) => new vscode.Range(position.line, start, position.line, end);
  // only the defs this file sees, as the compiler says
  const sees = await visibleTo(document, all, SOON), visible = lib.seenAt(document.uri.fsPath, position.line, sees);
  // a word a library declares with `language` or `statement`: its declaration
  const said = document.languageId === 'def-phrase' ? await readingAt(document, position) : null;
  const entryWord = document.languageId === 'def-phrase' && entryAt(document, position, visible, said);
  if (entryWord) return { all, hits: [{ ...entryWord.entry }], range: range(entryWord.start, entryWord.end), solid: [range(entryWord.start, entryWord.end)], dotted: [] };
  // The compiler says whether a word is a phrase's or a name: in `and bet bet` the first is one, the second the other.
  // Where it does not, a phrase that has the whole word wins; `a+b` is one name, while `a + b` is the plus phrase.
  const names = current ? lib.namesAt(current, position.line, sees) : new Map();
  const named = lib.variableAt(text, position.character, names);
  const def = said && said.phrase && lib.defSaid(said.phrase, visible);
  if (def) {
    const spans = list => list.map(([start, end]) => range(start, end)), own = lib.joinedSpans(said.solid, text);
    const [start, end] = own.find(([a, b]) => a <= position.character && position.character < b);
    const both = named && said.dotted.some(([a, b]) => a <= position.character && position.character < b); // `with bet`: the phrase's word, and the name
    return { all, hits: [{ ...def, def, line: def.group ?? def.line }], also: both ? { name: named.text, found: names.get(named.text) } : null, range: range(start, end), solid: spans(own), dotted: spans(said.dotted) };
  }
  const covers = named && (said ? !!said.phrase : lib.phrasesIn(text, visible).some(([start, end]) => start <= named.start && named.start + named.text.length <= end));
  if (named && !covers) {
    const namedRange = range(named.start, named.start + named.text.length);
    return { all, found: names.get(named.text), name: named.text, range: namedRange, solid: [namedRange], dotted: [] };
  }

  const hits = lib.findDefinitions(text, position.character, visible);
  if (hits.length) {
    const order = lib.defOrder(lib.orderStarts(document.uri.fsPath), all);
    const structure = lib.structureAt(text, position.character, visible, order);
    const spans = list => list.map(([start, end]) => range(start, end));
    return {
      all, hits, range: range(...hits[0].range),
      solid: structure ? spans(structure.keywords) : [range(...hits[0].range)],
      dotted: structure ? spans(structure.parts) : [],
    };
  }

  const column = position.character;
  // a word that is one argument of a phrase (`green` of `MESSAGE in green`): the phrase it fills
  if (hits.length === 0 && document.languageId === 'def-phrase') {
    const order = lib.defOrder(lib.orderStarts(document.uri.fsPath), all);
    const argument = lib.argumentAt(text, column, visible, order);
    if (argument && (argument.written || !names.has(argument.word))) {
      const spans = list => list.map(([start, end]) => range(start, end));
      const color = argument.written ? lib.colorNamed(argument.word, argument.name, lib.colorEntries(visible)) : null;
      return { all, hits: [argument.hit], argument: { ...argument, color: color && /colou?r|background/i.test(argument.name) ? color : null },
        range: range(argument.start, argument.end), solid: spans(argument.keywords), dotted: spans(argument.parts) };
    }
  }
  const word = lib.wordAt(text, column);
  if (!word) return null;
  const wordRange = range(word.start, word.start + word.text.length);
  // a statement in use (`shared port is 8000`), or an entry's own name:
  // point at the `statement shared NAME` that declares it
  const atStart = !text.slice(lib.writtenAt(text, column).from, word.start).trim();
  const declaration = /^(language|statement)\s+\w+$/.test(text);
  if (document.languageId === 'def-phrase' && (atStart || declaration)) {
    const entries = lib.findEntry(word.text, document.uri.fsPath, visible);
    if (entries.length) return { all, hits: entries, range: wordRange, solid: [wordRange], dotted: [] };
  }
  const made = document.languageId === 'def-phrase' && lib.madeBy(word.text, visible); // `POINT1`, named after `point at X and Y`
  if (made) return { all, made: { ...made, name: word.text }, range: wordRange, solid: [wordRange], dotted: [] };
  return null;
}

function lineRange(all, file, line) {
  return new vscode.Range(line, 0, line, all.find(i => i.file === file).lines[line].length);
}

// The symbol under the cursor, as found by lookup(), and every place it is used.
function referencesOf(found, file, line) {
  if (found.html && found.html.kind !== 'language') return lib.referencesForHtml(found.html, file, found.all);
  if (found.hits) {
    const hit = found.hits[0];
    return hit.pattern === undefined ? lib.referencesForWord(hit.name, found.all)
      : lib.referencesForPhrase(hit, found.all);
  }
  if (found.found) return lib.referencesForVariable(found.name, file, found.all, line);
  return [];
}

// Any error in a provider goes to the panel instead of failing silently.
// the colors' defaults (palette.json, from make_palette.py) and the user's settings over them
const palette = require('./palette.json');
const colorOf = (mode, name) => {
  const value = vscode.workspace.getConfiguration('def-phrase.colors').get(`${mode}.${name}`);
  return value || palette.colors[mode][name];
};

function logged(name, provide) {
  return async (...args) => {
    try { return await provide(...args); } catch (error) { log.appendLine(`${name} failed: ${error && error.stack || error}`); return undefined; }
  };
}

// A definition in a hover: its description, its examples (input → result), only its
// def line(s) (the body is a Ctrl+click away), and a link to it.
// A definition where it is used: its phrase, what it does, how the line groups, and where it is.
function describeUse(text, index, line, card, grouped) {
  text.appendCodeblock(card.title, 'def-phrase');
  describeComment(text, index, line);
  if (grouped) text.appendCodeblock(grouped, 'def-phrase');
  text.appendMarkdown(where(index.file, line));
}

function describe(text, index, line) {
  describeComment(text, index, line);
  text.appendCodeblock(lib.headerOf(index, line), 'def-phrase');
  text.appendMarkdown(where(index.file, line));
}

function describeComment(text, index, line) {
  const description = lib.splitDescription(lib.descriptionOf(index, line));
  // each comment line is its own line in the hover
  if (description.text) text.appendMarkdown(description.text.split('\n').join('  \n') + '\n\n');
  for (const example of description.examples) {
    text.appendCodeblock(example.result ? `${example.input}\n→ ${example.result}` : example.input, 'def-phrase');
  }
}

function where(file, line) {
  const folder = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(file));
  const name = folder ? require('path').relative(folder.uri.fsPath, file) : file;
  const target = vscode.Uri.file(file).with({ fragment: `L${line + 1}` });
  return `[${name}:${line + 1}](${target})`;
}


function activate(context) {
  setTimeout(() => watchProblems(context), 0);
  registerCommands(context);
  registerPackageFiles(context);
  serveBodies(context);
  log = vscode.window.createOutputChannel('def-phrase');
  context.subscriptions.push(log);
  let compilerCheckScheduled = false;
  const checkCompiler = document => {
    if (compilerCheckScheduled || document.languageId !== 'def-phrase') return;
    compilerCheckScheduled = true;
    setTimeout(() => needCompiler(context), 2000);
    setTimeout(() => startChecks(context), 5000);
  };
  vscode.workspace.textDocuments.forEach(checkCompiler);
  context.subscriptions.push(vscode.workspace.onDidOpenTextDocument(checkCompiler));
  // the colors: settings def-phrase.colors.dark.NAME and def-phrase.colors.light.NAME, whose
  // defaults are the palette (palette.json, from make_palette.py)
  // a theme color id like charts.yellow is the CSS variable --vscode-charts-yellow
  const css = color => color.startsWith('#') ? color : `var(--vscode-${color.replace(/\./g, '-')})`;
  const line = part => {
    const name = part === 'word' ? 'underlineWord' : 'underlineArgument';
    const style = color => part === 'word'
      ? { borderStyle: 'none none solid none', borderWidth: '0 0 1px 0', borderColor: css(color) }
      // arguments: 4px dashes with 5px gaps. VS Code has no option for dash spacing, so the
      // dashes are a background drawn through textDecoration (works, but isn't an official API)
      : { textDecoration: `none; background-image: linear-gradient(to right, ${css(color)} 4px, transparent 4px); `
          + 'background-size: 9px 1px; background-repeat: repeat-x; background-position: left bottom' };
    return vscode.window.createTextEditorDecorationType({
      light: style(colorOf('light', name)), dark: style(colorOf('dark', name)),
    });
  };
  // the syntax colors go into editor.tokenColorCustomizations (user settings). Without any
  // changed color nothing is written and the extension's defaults apply; the rules of other
  // languages that the user wrote are kept
  const applyColors = async () => {
    const ours = new Set(palette.scopes.map(([scopes]) => JSON.stringify(scopes)));
    const rulesFor = mode => palette.scopes.map(([scopes, name, style]) => ({
      scope: scopes, settings: style ? { foreground: colorOf(mode, name), fontStyle: style } : { foreground: colorOf(mode, name) },
    }));
    const changed = ['dark', 'light'].some(mode => Object.keys(palette.colors[mode])
      .some(name => colorOf(mode, name) !== palette.colors[mode][name]));
    const editor = vscode.workspace.getConfiguration('editor');
    const current = JSON.parse(JSON.stringify(editor.inspect('tokenColorCustomizations').globalValue || {}));
    const others = list => (list || []).filter(rule => !ours.has(JSON.stringify(rule.scope)));
    const semantic = JSON.parse(JSON.stringify(editor.inspect('semanticTokenColorCustomizations').globalValue || {}));
    const light = '[*Light*]';
    for (const [holder, mode] of [[semantic, 'dark'], [semantic[light] = semantic[light] || {}, 'light']]) {
      holder.rules = holder.rules || {};
      for (const [key, name] of [['function:def-phrase', 'phrase'], ['variable:def-phrase', 'variable']]) {
        if (changed) holder.rules[key] = colorOf(mode, name); else delete holder.rules[key];
      }
    }
    current.textMateRules = others(current.textMateRules);
    current[light] = current[light] || {};
    current[light].textMateRules = others(current[light].textMateRules);
    if (changed) {
      current.textMateRules.push(...rulesFor('dark'));
      current[light].textMateRules.push(...rulesFor('light'));
    }
    // drop what became empty, so the settings file stays clean
    const tidy = value => {
      for (const key of Object.keys(value)) {
        const v = value[key];
        if (Array.isArray(v) ? !v.length : v && typeof v === 'object' ? (tidy(v), !Object.keys(v).length) : false) delete value[key];
      }
      return value;
    };
    const same = (a, b) => JSON.stringify(a || {}) === JSON.stringify(b || {});
    const before = editor.inspect('tokenColorCustomizations').globalValue;
    const beforeSemantic = editor.inspect('semanticTokenColorCustomizations').globalValue;
    const t = tidy(current), m = tidy(semantic);
    if (!same(before, t)) await editor.update('tokenColorCustomizations', Object.keys(t).length ? t : undefined, vscode.ConfigurationTarget.Global);
    if (!same(beforeSemantic, m)) await editor.update('semanticTokenColorCustomizations', Object.keys(m).length ? m : undefined, vscode.ConfigurationTarget.Global);
  };
  // a line under `Proofs:` ends with a badge, whether it is proven or taken as true: the hover on the line says why it is not proven
  const badge = (text, name) => {
    const style = mode => {
      const color = colorOf(mode, name), faint = alpha => color.startsWith('#') ? color + alpha : 'transparent';
      // round corners and room at the sides are no options of VS Code: they go in through textDecoration, as the dashes of the underline do
      return { after: { color: css(color), backgroundColor: faint('22'), border: `1px solid ${faint('66')}`,
        textDecoration: 'none; border-radius: 0.7em; padding: 0 0.6em; font-size: 0.8em; vertical-align: middle' } };
    };
    return vscode.window.createTextEditorDecorationType({ after: { contentText: text, margin: '0 0 0 1em' },
      rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed, light: style('light'), dark: style('dark') });
  };
  // and a line that uses a word with what it needs not shown has a quiet mark under it: the hover says what it needs
  const needed = vscode.languages.createDiagnosticCollection('def-phrase proofs');
  context.subscriptions.push(needed);
  const showProofs = logged('proofs', async editor => {
    if (!editor || editor.document.languageId !== 'def-phrase') return;
    const { document } = editor, told = [...await seenProofs(document) || []].filter(([n]) => n < document.lineCount);
    const at = n => { const text = document.lineAt(n).text; return new vscode.Range(n, text.length - text.trimStart().length, n, text.trimEnd().length); };
    const proofs = told.filter(([, line]) => line.proof);
    editor.setDecorations(badges.proven, proofs.filter(([, line]) => line.shown && !line.taken).map(([n]) => at(n)));
    editor.setDecorations(badges.taken, proofs.filter(([, line]) => line.taken).map(([n]) => ({ range: at(n), hoverMessage: 'taken as true: the word is in C, which the compiler does not read' })));
    editor.setDecorations(badges.unproven, proofs.filter(([, line]) => !line.shown).map(([n, line]) => ({ range: at(n), hoverMessage: line.why })));
    needed.set(document.uri, told.filter(([, line]) => !line.proof).map(([n, line]) => {
      const mark = new vscode.Diagnostic(at(n), line.why.join('\n'), vscode.DiagnosticSeverity.Hint);
      mark.source = 'def-phrase';
      return mark;
    }));
  });
  const makeLines = () => {
    clearUnderline();
    if (underline) underline.dispose();
    if (dotted) dotted.dispose();
    underline = line('word');
    dotted = line('argument');
    if (badges) Object.values(badges).forEach(one => one.dispose());
    badges = { proven: badge('proven', 'proven'), unproven: badge('not proven', 'notProven'), taken: badge('taken as true', 'takenAsTrue') };
    vscode.window.visibleTextEditors.forEach(showProofs);
  };
  makeLines();
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
    if (event.affectsConfiguration('def-phrase.colors')) { makeLines(); applyColors().catch(error => log.appendLine(`colors: ${error.message}`)); }
  }));
  applyColors().catch(error => log.appendLine(`colors: ${error.message}`));
  context.subscriptions.push({ dispose: () => { underline.dispose(); dotted.dispose(); Object.values(badges).forEach(one => one.dispose()); } });
  context.subscriptions.push(
    vscode.window.onDidChangeTextEditorSelection(clearUnderline),
    vscode.window.onDidChangeActiveTextEditor(clearUnderline),
    vscode.window.onDidChangeTextEditorVisibleRanges(clearUnderline),
    vscode.workspace.onDidChangeTextDocument(clearUnderline),
  );
  log.appendLine(`def-phrase ${context.extension.packageJSON.version} started: Ctrl+click and hover are on`);
  const selector = { language: 'def-phrase' };
  const watcher = vscode.workspace.createFileSystemWatcher('**/*.def');
  const recolor = new vscode.EventEmitter();
  let soon = null; // many files changed at once are one change
  told = () => { clearTimeout(soon); soon = setTimeout(() => recolor.fire(), 50); };
  const forget = () => { for (const world of worlds.values()) world.stale = true; askAgain(); told(); };
  context.subscriptions.push(recolor);
  watcher.onDidChange(forget);
  watcher.onDidCreate(forget);
  watcher.onDidDelete(forget);
  const packages = vscode.workspace.createFileSystemWatcher('**/package.{txt,sum}');
  packages.onDidChange(forget);
  packages.onDidCreate(forget);
  packages.onDidDelete(forget);
  forgetAll = forget;
  context.subscriptions.push(watcher, packages);

  context.subscriptions.push(vscode.languages.registerDefinitionProvider(selector, {
    provideDefinition: logged('Ctrl+click', async (document, position) => {
      const said = await explain(document, position);
      if (said && said.target) {
        const there = new vscode.Position(said.target.line, 0);
        return [{ originSelectionRange: new vscode.Range(position.line, said.start, position.line, said.end),
          targetUri: vscode.Uri.file(said.target.file), targetRange: new vscode.Range(there, there), targetSelectionRange: new vscode.Range(there, there) }];
      }
      if (said && said.c) return undefined;
      const found = await lookup(document, position);
      if (!found) return undefined;
      // the whole phrase ("home page") is underlined, not just the word under the mouse
      // a color's name goes to where it is set (`self["colors"]["yellow"] is "33"`); its phrase is
      // a click on the phrase's own words away
      const color = found.argument && found.argument.color;
      const targets = found.html ? found.targets.map(t => [t.file, t.line])
        : color && color.file !== undefined ? [[color.file, color.line]]
        : found.hits ? found.hits.map(h => [h.file, h.line])
        : found.made ? [[found.made.index.file, found.made.def.line]] : [[found.found.file, found.found.line]];
      return targets.map(([file, line]) => {
        const target = lineRange(found.all, file, line);
        return { originSelectionRange: found.range, targetUri: vscode.Uri.file(file), targetRange: target, targetSelectionRange: target };
      });
    }),
  }));

  context.subscriptions.push(vscode.languages.registerReferenceProvider(selector, {
    provideReferences: logged('Find All References', async (document, position) => {
      const found = await lookup(document, position);
      if (!found) return [];
      return referencesOf(found, document.uri.fsPath, position.line).map(ref =>
        new vscode.Location(vscode.Uri.file(ref.file),
          new vscode.Range(ref.line, ref.start, ref.line, ref.end)));
    }),
  }));

  context.subscriptions.push(vscode.languages.registerHoverProvider(selector, {
    provideHover: logged('hover', async (document, position) => {
      clearUnderline();
      const said = await explain(document, position);
      if (said && said.c) return embeddedHover(document, position);
      if (said) {
        const spans = list => list.map(([start, end]) => new vscode.Range(position.line, start, position.line, end));
        showUnderline(document, spans(said.solid), spans(said.dotted));
        return new vscode.Hover(new vscode.MarkdownString(said.markdown), new vscode.Range(position.line, said.start, position.line, said.end));
      }
      // every hover underlines what it is about
      const marked = (markdown, start, end) => {
        const range = new vscode.Range(position.line, start, position.line, end);
        underlineAt(document, position, [range]);
        return new vscode.Hover(new vscode.MarkdownString(markdown), range);
      };
      const all = document.languageId === 'def-phrase' ? await indexes(document) : [];
      const current = all.find(i => i.file === document.uri.fsPath);
      const ownLine = !current || (!lib.isComment(current, position.line) &&
        !current.bodyLines.has(position.line) && !current.htmlLines.has(position.line));
      // a word of a library's entry, of a line its language has in a body of C, or of the compiler: what it means
      if (document.languageId === 'def-phrase' && current && ownLine) {
        const entryWord = entryAt(document, position, await visibleTo(document, all), await readingAt(document, position));
        if (entryWord) {
          const owner = all.find(i => i.file === entryWord.entry.file);
          const help = owner ? lib.entryDescription(owner, entryWord.entry.line) : '';
          return marked(`**${entryWord.entry.name}** (${entryWord.entry.kind}): ${help || 'declared in ' + path.basename(entryWord.entry.file)}`, entryWord.start, entryWord.end);
        }
      }
      if (document.languageId === 'def-phrase' && (!current || (!lib.isComment(current, position.line) && !current.htmlLines.has(position.line)))) {
        const word = current && lib.compilerWordAt(current, position.line, position.character);
        if (word) return marked(`**${word.word}**: ${word.help}`, word.start, word.end);
      }
      // a language key (an entry kind, a field, or a cycle/phase in a hook): its own help
      if (document.languageId === 'def-phrase' && ownLine) {
        const key = lib.keyAt(document.lineAt(position.line).text, position.character);
        if (key) return marked(lib.KEY_HELP[key.key], key.start, key.end);
      }
      const found = await lookup(document, position);
      if (!found) return document.languageId === 'def-phrase' ? embeddedHover(document, position) : undefined;
      const text = new vscode.MarkdownString();
      if (found.html) {
        // a def (a script, a view, a language, a {name} that is a def) is shown with its
        // description; a variable or an api line is shown as that line
        const isDef = target => ['puts in', 'the view', 'is the def', 'the language', 'comes from'].includes(target.label);
        const intro = {
          field: found.targets.length ? `**{${found.html.value}}** in the page:`
            : `**{${found.html.value}}** is not filled in anywhere: nothing replaces it (\`with "{${found.html.value}}" replaced by ...\`), and no \`put ... at "${found.html.value}"\` sends it.`,
          api: `The api at **${found.html.value}**:`,
          def: `This element's content is the result of **${found.html.value}**:`,
        }[found.html.kind];
        if (intro) text.appendMarkdown(intro + '\n\n');
        found.targets.forEach((target, i) => {
          const index = found.all.find(x => x.file === target.file);
          if (found.html.kind === 'field') text.appendMarkdown(`${i ? '\n\n' : ''}It ${target.label}:\n\n`);
          if (isDef(target)) describe(text, index, target.line);
          else {
            text.appendCodeblock(index.lines[target.line].trim(), 'def-phrase');
            text.appendMarkdown(where(target.file, target.line));
          }
        });
      } else if (found.hits) {
        if (found.argument) {
          const { word, name, written, color } = found.argument;
          text.supportHtml = true;
          text.appendMarkdown(`**${word}** is what ${name} is given` + (written ? ', as written: the word itself, not a value' : '') + '.');
          if (color) text.appendMarkdown(` It is a color: <span style="color:${color.color};">■■■</span> ${color.color}` +
            (color.code !== undefined ? ` (\`"${color.code}"\` in \`${color.table}\`)` : '') + '.');
          text.appendMarkdown('\n\n');
        }
        const read = await readingAt(document, position);
        const cards = found.hits.map(hit => {
          const index = found.all.find(x => x.file === hit.file);
          // on a definition itself the whole header is what matters
          const here = hit.file === document.uri.fsPath && hit.line === position.line;
          return { hit, index, card: here ? null : help.cardOf(index, hit.def ? hit.def.line : hit.line, hit.pattern) }; // its own phrase of a shared body
        });
        // the one the compiler takes, when it says
        const taken = read ? cards.filter(c => c.card && c.card.title === read.phrase) : [];
        (taken.length ? taken.slice(0, 1) : cards).forEach(({ hit, index, card }, i) => {
          if (i) text.appendMarkdown('\n\n---\n\n');
          if (card) describeUse(text, index, hit.line, card, read && read.grouped);
          else describe(text, index, hit.line);
        });
      } else if (found.made) {
        const { name, def, index, parts } = found.made;
        text.appendMarkdown(`**${name}** is a ${def.pattern.split(/\s+/)[0]}, what this word makes: its parts are ${parts.map(p => `\`"${p}"\``).join(', ')}.\n\n`);
        describe(text, index, def.line);
      }
      const named = found.also || (found.found ? found : null);
      if (named) {
        const index = found.all.find(x => x.file === named.found.file);
        text.appendMarkdown(found.also ? `\n\n---\n\nIts value is **${named.name}**, which gets its first value here:\n\n` : `**${named.name}** gets its first value here:\n\n`);
        text.appendCodeblock(index.lines[named.found.line].trim(), 'def-phrase');
        text.appendMarkdown(where(named.found.file, named.found.line));
      }
      await underlineAt(document, position, found.solid, found.dotted);
      return new vscode.Hover(text, found.range);
    }),
  }));

  // Colors get a box before them. A hex color (`"#0dbc79"`, `#2f5d50` in CSS) gets VS Code's own,
  // which opens the color picker and writes the hex picked. A color's name (a name in a colors or
  // backgrounds table, or a word given as written to COLOR or BACKGROUND) gets one that only shows
  // it: the name is a word of the table, not a value to pick; its hover says where it is set.
  const colorsOf = async document => {
    const all = await indexes(document);
    const current = all.find(i => i.file === document.uri.fsPath);
    if (!current) return [];
    const visible = await visibleTo(document, all);
    return lib.colorsIn(current, visible, lib.defOrder(lib.orderStarts(document.uri.fsPath), all));
  };
  context.subscriptions.push(vscode.languages.registerColorProvider(selector, {
    provideDocumentColors: logged('color boxes', async document => {
      const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
      return (await colorsOf(document)).filter(found => found.hex).map(found =>
        new vscode.ColorInformation(new vscode.Range(found.line, found.start, found.line, found.end), new vscode.Color(...rgb(found.color), found.alpha ?? 1)));
    }),
    provideColorPresentations: logged('color picked', (color) => {
      const byte = c => Math.round(c * 255).toString(16).padStart(2, '0');
      return [new vscode.ColorPresentation('#' + [color.red, color.green, color.blue].map(byte).join('') + (color.alpha < 1 ? byte(color.alpha) : ''))];
    }),
  }));
  const shownBox = vscode.window.createTextEditorDecorationType({
    before: { contentText: '\u00a0', width: '0.8em', height: '0.8em', margin: '0.1em 0.2em 0 0.2em', border: '1px solid', borderColor: new vscode.ThemeColor('editorWidget.border') },
  });
  context.subscriptions.push(shownBox);
  const showNamedColors = logged('named color boxes', async editor => {
    if (!editor || editor.document.languageId !== 'def-phrase') return;
    const named = (await colorsOf(editor.document)).filter(found => !found.hex);
    editor.setDecorations(shownBox, named.map(found => {
      const hover = new vscode.MarkdownString(`**${found.name}** is the color ${found.color}` +
        (found.code !== undefined ? `: \`"${found.code}"\` in \`${found.table}\`` : ', by its name') +
        (found.from ? `, set at ${where(found.from.file, found.from.line)}` : '') + '. Change it there; this box only shows it.');
      return { range: new vscode.Range(found.line, found.start, found.line, found.end), hoverMessage: hover,
        renderOptions: { before: { backgroundColor: found.color } } };
    }));
  });
  let boxesLater = null;
  const showAllNamedColors = () => {
    clearTimeout(boxesLater);
    boxesLater = setTimeout(() => vscode.window.visibleTextEditors.forEach(editor => { showNamedColors(editor); showProofs(editor); }), 300);
  };
  context.subscriptions.push(
    vscode.window.onDidChangeVisibleTextEditors(showAllNamedColors),
    vscode.workspace.onDidChangeTextDocument(showAllNamedColors),
    recolor.event(showAllNamedColors),
  );
  showAllNamedColors();

  // Color each def phrase as one item ("count the visit"), from the real defs,
  // on top of the grammar's colors.
  // def phrases are "function" (blue), your variables "variable" (yellow), and comment
  // lines "comment" (the grammar has no comment rule: C and HTML bodies have their own)
  // the words that decide what runs (`if`, `repeat`) are "control", and `is`, `and`, `not` are "joining",
  // and the words of a library's statements wherever they stand, `from` in `(1 + 2 from lib/math)` too: "statement"
  const legend = new vscode.SemanticTokensLegend(['function', 'variable', 'comment', 'statement', 'control', 'joining'], []);
  context.subscriptions.push(vscode.languages.registerDocumentSemanticTokensProvider(selector, {
    onDidChangeSemanticTokens: recolor.event,
    provideDocumentSemanticTokens: logged('colors', async document => {
      const all = await indexes(document);
      const current = all.find(i => i.file === document.uri.fsPath);
      const tokens = new vscode.SemanticTokensBuilder(legend);
      // only the defs this file sees, and the variables of the files it uses
      const visible = await visibleTo(document, all);
      const reading = await readLines(document), entries = lib.entriesIn(visible);
      const KIND = { phrase: 0, name: 1, control: 4, joining: 5 };
      const files = lib.filesNamed(textOf(document), document.uri.fsPath);
      for (let n = 0; n < document.lineCount; n++) {
        const line = document.lineAt(n).text;
        // in a view's HTML, {name} is a variable
        if (current.htmlLines.has(n)) {
          for (const m of line.matchAll(/\{(\w+)\}/g)) tokens.push(n, m.index + 1, m[1].length, 1, 0);
          continue;
        }
        if (lib.isComment(current, n)) {
          const start = line.length - line.trimStart().length;
          tokens.push(n, start, line.trimEnd().length - start, 2, 0);
          continue;
        }
        // def lines and `resources` are colored by the grammar; other bodies by their language
        // a line of a language whose body is C: the words the language says are its own
        const own = lib.ownLineAt(current, n);
        if (own) {
          for (const word of lib.wordsOwn(line, own.own)) if (!word.kind) tokens.push(n, word.start, word.end - word.start, 4, 0);
          continue;
        }
        if (current.bodyLines.has(n) || current.definitionLines.has(n) ||
            current.resources.own.has(n) || /^\s*def\s/.test(line) || /^\s+on\s+\w+\s+in\s+c\s*$/.test(line)) continue;
        const titled = help.titledAt(current, n, visible);
        if (titled) { // a flag: its own words, and what fills them; or a title
          if (titled.title) tokens.push(n, titled.start, titled.end - titled.start, 3, 0);
          const flags = titled.flags || [];
          for (const [start, end, type] of [...flags.flatMap(flag => flag.solid.map(s => [...s, 3])), ...flags.flatMap(flag => flag.dotted.map(s => [...s, 1]))].sort((a, b) => a[0] - b[0])) tokens.push(n, start, end - start, type, 0);
          continue;
        }
        if (!line.trim()) continue;
        const said = lib.statementWordsIn(line, entries, files).map(w => [w.start, w.end, 3]);
        const apart = ([start, end]) => !said.some(([s, e]) => start < e && s < end); // a statement's word is not a phrase's
        const colored = lib.coloredOn(line, n, reading, visible, lib.seenAt(document.uri.fsPath, n, visible), lib.namesAt(current, n, visible));
        const items = [...said, ...colored.filter(apart).map(([start, end, kind]) => [start, end, KIND[kind]])];
        for (const [start, end, type] of items.sort((a, b) => a[0] - b[0])) tokens.push(n, start, end - start, type, 0);
      }
      return tokens.build();
    }),
  }, legend));

  // IntelliSense: def phrases (with tab stops for their arguments), variables, statements and
  // names under `resources` (lib.completionsAt); a body in another language gets that language's own
  const KINDS = {
    statement: vscode.CompletionItemKind.Keyword, phrase: vscode.CompletionItemKind.Function,
    follow: vscode.CompletionItemKind.Operator, variable: vscode.CompletionItemKind.Variable,
    import: vscode.CompletionItemKind.File,
  };

  // What `def-phrase find --json` says for a typed line, cached for both completion providers so a
  // Ctrl+Space asks the compiler once. The indexes belong to the libraries' packages (`find.index`).
  const finds = new Map(); // file + line typed -> { write, phrases }
  const findFor = (document, typed) => {
    const file = document.uri.fsPath;
    const compiler = compilerOf(file);
    if (!compiler) return Promise.resolve(null);
    const key = file + '\n' + typed;
    if (!finds.has(key)) {
      if (finds.size > 100) finds.clear();
      finds.set(key, run(compiler, ['find', '--json', typed, file], pathNode.dirname(file)).then(result => {
        if (result.error && result.errors) log.appendLine(`find of ${file}: ${result.errors}`);
        return lib.parseFindJson(result.output || '') || { write: [], phrases: [] };
      }));
    }
    return finds.get(key);
  };

  // Runtime model fallback: when `find` has no phrase by its words, Copilot picks existing phrases
  // from the installed packages. Cached per file and typed line; a newer line cancels the old request.
  const meanings = new Map(); // file + '\n' + typed -> { promise, request }
  const lastMeaning = new Map(); // file -> { key, request }
  const stopLastMeaning = file => {
    const last = lastMeaning.get(file);
    if (!last) return;
    last.request.cancel();
    if (meanings.has(last.key) && meanings.get(last.key).request === last.request) meanings.delete(last.key);
    lastMeaning.delete(file);
  };
  const phraseMeaning = async (document, typed, token, all) => {
    if (!vscode.workspace.isTrusted || !vscode.workspace.getConfiguration('def-phrase').get('suggestByMeaning', false)) return [];
    if (token && token.isCancellationRequested) return [];
    const file = document.uri.fsPath;
    const key = file + '\n' + typed;
    const kept = meanings.get(key);
    if (kept) return kept.promise;
    if (meanings.size > 100) meanings.clear();
    stopLastMeaning(file);
    const models = await copilotModels();
    if (!models.length || (token && token.isCancellationRequested)) return [];
    const candidates = lib.findCandidates(file, all);
    if (!candidates.length) return [];
    stopLastMeaning(file);
    const request = modelToken(token);
    let ok = false;
    const entry = { request, promise: null };
    entry.promise = (async () => {
      try {
        const reply = await askModel(models[0], lib.phrasePickPrompt({ typed, candidates }), request);
        if (request.isCancellationRequested || (token && token.isCancellationRequested)) return [];
        const picked = lib.phrasesFromReply(reply, candidates, typed);
        ok = true;
        return picked;
      } catch (error) {
        log.appendLine(`the language model (finding phrases): ${error && error.message || error}`);
        return [];
      } finally {
        const last = lastMeaning.get(file);
        if (last && last.request === request) lastMeaning.delete(file);
      }
    })();
    meanings.set(key, entry);
    lastMeaning.set(file, { key, request });
    const forget = () => {
      if (meanings.get(key) === entry) meanings.delete(key);
    };
    entry.promise.then(() => {
      if (!ok || request.isCancellationRequested) forget();
    }, forget);
    return entry.promise;
  };

  // ITEM, a completion at POSITION, brings the resources ADDS. An edit beside the line being typed is
  // refused when it is at the line's own end, the end of the file: there it is part of what is written.
  function addResources(item, document, position, adds) {
    const at = lib.useInsertion(textOf(document), adds);
    if (at.line !== position.line) {
      item.additionalTextEdits = [vscode.TextEdit.insert(new vscode.Position(at.line, at.character), at.text)];
      return;
    }
    const plain = text => text.replace(/[$}\\]/g, ch => '\\' + ch);
    const written = typeof item.insertText === 'string' ? plain(item.insertText) : item.insertText.value;
    item.insertText = new vscode.SnippetString(written + (/\$(0|\{0)/.test(written) ? '' : '$0') + plain(at.text));
    item.keepWhitespace = true;
  }

  // One phrase as a completion snippet that brings the resources it needs (EXTRA_USES, for the
  // rest of the line, besides the phrase's own). The range is the phrase's place in the line.
  function phraseItem(document, position, text, hit, all, partial, extraUses, order) {
    const { from, to } = lib.writtenAt(text, position.character), said = text.slice(from, to).replace(/\s*[.?:;]$/, '');
    const def = lib.phraseDefinition(hit, all);
    const snippet = lib.findSnippet(hit.phrase, def);
    const place = partial ? lib.phrasePlacement(said, position.character - from, hit.phrase, def) : null;
    const start = place ? from + place.start : from;
    const end = place ? from + place.end : from + said.length;
    const item = new vscode.CompletionItem(snippet.label, vscode.CompletionItemKind.Function);
    item.insertText = new vscode.SnippetString(snippet.insert);
    item.filterText = text.slice(start, position.character); // the finder matched it: let it stay listed
    item.range = new vscode.Range(position.line, start, position.line, end);
    item.sortText = '\u0001' + String(order).padStart(3, '0');
    const needed = [...new Set([...(hit.use ? [hit.use] : []), ...(extraUses || [])].filter(Boolean))];
    const adds = needed.filter(use => !lib.resourceNames(textOf(document)).includes(use));
    item.detail = 'def-phrase: ' + (hit.file ? pathNode.basename(hit.file) : 'phrase') + (adds.length ? ' · adds ' + adds.join(', ') : '');
    const doc = [];
    if (hit.does) doc.push(hit.does);
    if (hit.kinds.length) doc.push('Takes or gives: ' + hit.kinds.join('; '));
    for (const example of hit.examples) doc.push('`' + example.line + '`' + (example.gives ? ' → `' + example.gives + '`' : ''));
    for (const use of needed) doc.push('Needs the resource `' + use + '`.');
    if (doc.length) item.documentation = new vscode.MarkdownString(doc.join('\n\n'));
    if (adds.length) addResources(item, document, position, adds);
    return item;
  }

  // The phrases `find` ranked for the typed line, as completion snippets that bring their
  // resources. The range is the line's text, so taking one replaces what was typed with the phrase;
  // a phrase picked by meaning replaces only the part from its first word already typed.
  function findPhraseItems(document, position, text, located, all, partial = false) {
    const items = [], seen = new Set();
    for (const hit of located.phrases || []) {
      if (!hit.phrase || seen.has(hit.phrase)) continue;
      seen.add(hit.phrase);
      items.push(phraseItem(document, position, text, hit, all, partial, [], items.length));
    }
    return items;
  }

  // Phrases picked by meaning as completions only when the rewritten line reads: any resources the
  // whole line needs besides the phrase's own are found by the compiler and added with it.
  async function meaningPhraseItems(document, position, text, hits, all, token) {
    const { from, to } = lib.writtenAt(text, position.character);
    const file = document.uri.fsPath;
    const compiler = compilerOf(file);
    const indent = /^\s*/.exec(text)[0];
    const items = [];
    for (const hit of hits) {
      if (token && token.isCancellationRequested) return [];
      const def = lib.phraseDefinition(hit, all);
      const line = lib.lineWithPhrase(text.slice(from, to), hit.phrase, def);
      let extraUses = [];
      if (compiler) {
        const read = await withNeededUses(compiler, document, position.line, position.line + 1, lib.inLine(text, from, to, [line]), indent, hit.use ? [hit.use] : [], token);
        if (!read || read.error) continue; // it does not read in this file: not a fit
        extraUses = read.uses.filter(use => use !== hit.use);
      }
      items.push(phraseItem(document, position, text, hit, all, true, extraUses, items.length));
    }
    return items;
  }

  context.subscriptions.push(vscode.languages.registerCompletionItemProvider(selector, {
    provideCompletionItems: logged('completions', async (document, position, token, completion) => {
      const all = await indexes(document);
      const current = all.find(i => i.file === document.uri.fsPath);
      if (!current) return [];
      const language = lib.bodyLanguageAt(current, position.line);
      // in def-phrase, the extra trigger characters (for HTML and CSS) open nothing
      if (!language && completion.triggerCharacter && completion.triggerCharacter !== '.') return [];
      if (language) return embeddedCompletions(document, position, language, completion.triggerCharacter);
      const invoked = completion && completion.triggerKind === vscode.CompletionTriggerKind.Invoke;
      let found = lib.completionsAt(current, position.line, position.character, all);
      const text = document.lineAt(position.line).text, place = lib.writtenAt(text, position.character);
      const typed = text.slice(place.from, position.character).trim(); // of the sentence being written
      const header = { test: said => lib.started.typed.test(said) || /^(\/\/|statement\b|language\b|mistake\b)/.test(said) };
      // Ctrl+Space on a line of code: the find index ranks the phrases that fit what was typed,
      // instead of listing the whole library. An empty line has nothing to rank yet.
      const codeLine = invoked && !header.test(typed) &&
        !(lib.bodyLanguageAt(current, position.line) || lib.isComment(current, position.line) || lib.underResources(current.lines, position.line));
      const ranked = codeLine && typed && vscode.workspace.isTrusted ? await findFor(document, typed) : null;
      if (codeLine) found = found.filter(item => item.kind !== 'phrase' && item.kind !== 'follow');
      // a line `find` wrote is a good match only when it reads in this file (a form that leaves a
      // name unset, like `delta is object`, is no match: the meaning fallback may pick a real phrase)
      const foundLines = ranked ? lib.usableFindLines(typed, ranked.write || []) : [];
      let foundLine = [];
      if (foundLines.length) {
        const compiler = compilerOf(document.uri.fsPath);
        if (!compiler) foundLine = foundLines;
        else {
          const indent = /^\s*/.exec(text)[0];
          const read = await withNeededUses(compiler, document, position.line, position.line + 1,
            lib.inLine(text, place.from, place.to, foundLines.map(f => f.text)), indent, foundLines.flatMap(f => f.uses || []), token);
          if (read && !read.error) foundLine = foundLines.map(f => ({ ...f, uses: read.uses }));
        }
      }
      let picked = [];
      if (codeLine && typed && !foundLine.length && !(ranked && ranked.phrases && ranked.phrases.length)) {
        const hits = await phraseMeaning(document, typed, token, all);
        if (token && token.isCancellationRequested) return [];
        picked = await meaningPhraseItems(document, position, text, hits, all, token);
      }
      if (token && token.isCancellationRequested) return [];
      const items = found.map(found => {
        const made = new vscode.CompletionItem(found.label, KINDS[found.kind]);
        made.insertText = new vscode.SnippetString(found.insert);
        made.filterText = found.filter;
        made.sortText = found.sort + found.label;
        made.range = new vscode.Range(position.line, found.start, position.line, position.character);
        if (found.detail) made.detail = found.detail;
        if (found.documentation) made.documentation = new vscode.MarkdownString(found.documentation);
        return made;
      });
      if (ranked) items.push(...findPhraseItems(document, position, text, ranked, all));
      items.push(...picked);
      return items;
    }),
  }, '.', '<', ':', '"', '/'));

  // The line being typed, as the phrases would write it: `def-phrase find` is given the line, and what it
  // writes is listed first (setting "def-phrase.suggestLines"). Taking one writes the line, and adds the
  // resources it needs. A space asks too, so the list follows the words as they are typed.
  context.subscriptions.push(vscode.languages.registerCompletionItemProvider(selector, {
    provideCompletionItems: logged('line suggestions', async (document, position, token, completion) => {
      if (!vscode.workspace.isTrusted || !vscode.workspace.getConfiguration('def-phrase').get('suggestLines', true)) return [];
      const invoked = completion && completion.triggerKind === vscode.CompletionTriggerKind.Invoke;
      if (invoked) { // Ctrl+Space in a plan written as comments, or over a def
        const items = [...defineCompletions(document, position), ...wordCompletions(document, position), ...(await describeCompletions(document, position, token) || []), ...(await planCompletions(document, position, token) || [])];
        if (items.length) return items;
      }
      const text = document.lineAt(position.line).text, place = lib.writtenAt(text, position.character);
      const typed = text.slice(place.from, position.character).trim(); // of the sentence being written
      // two words at least, and not a comment, a header, a resource or a body in another language
      if (typed.split(/\s+/).length < 2 || lib.started.typed.test(typed) || /^(\/\/|statement\b|language\b|mistake\b)/.test(typed)) return [];
      const all = await indexes(document);
      const current = all.find(i => i.file === document.uri.fsPath);
      if (current && (lib.bodyLanguageAt(current, position.line) || lib.isComment(current, position.line) || lib.underResources(current.lines, position.line))) return [];
      const file = document.uri.fsPath;
      const compiler = compilerOf(file);
      if (!compiler) return [];
      await new Promise(done => setTimeout(done, 150)); // a key typed meanwhile asks again
      if (token.isCancellationRequested) return [];
      const located = await findFor(document, typed);
      if (token.isCancellationRequested || !located) return [];
      const found = lib.usableFindLines(typed, located.write || []);
      const indent = /^\s*/.exec(text)[0];
      let lines = [];
      let foundReads = false;
      if (found.length) {
        const read = await withNeededUses(compiler, document, position.line, position.line + 1,
          lib.inLine(text, place.from, place.to, found.map(f => f.text)), indent, found.flatMap(f => f.uses || []), token);
        if (read && !read.error) {
          foundReads = true;
          lines = found.map(f => ({ ...f, uses: [...new Set([...(f.uses || []), ...read.uses])] }));
        }
      }
      if (token.isCancellationRequested) return [];
      if (invoked && !foundReads && !(located.phrases || []).length) {
        const hits = await phraseMeaning(document, typed, token, all);
        if (token.isCancellationRequested) return [];
        const picked = [];
        for (const hit of hits) {
          const def = lib.phraseDefinition(hit, all);
          const line = lib.lineWithPhrase(typed, hit.phrase, def);
          const read = await withNeededUses(compiler, document, position.line, position.line + 1, lib.inLine(text, place.from, place.to, [line]), indent, hit.use ? [hit.use] : [], token);
          if (!read || read.error) continue;
          picked.push({ text: line, uses: read.uses });
        }
        lines = picked; // only phrases that read replace the finder's line
      }
      const start = place.from;
      return lib.lineCompletions(lines, typed).map((suggestion, n) => {
        const item = new vscode.CompletionItem(suggestion.label, vscode.CompletionItemKind.Snippet);
        item.insertText = suggestion.lines.map((l, i) => (i ? indent : '') + l).join('\n');
        item.filterText = text.slice(start, position.character); // the finder matched it: let it stay listed
        item.range = new vscode.Range(position.line, start, position.line, place.to);
        item.sortText = '\u0000' + String(n).padStart(3, '0');
        item.preselect = n === 0;
        const adds = suggestion.uses.filter(use => !lib.resourceNames(textOf(document)).includes(use));
        item.detail = 'def-phrase: as the phrases write it' + (adds.length ? ' · adds ' + adds.join(', ') : '');
        item.documentation = new vscode.MarkdownString().appendCodeblock(lib.withResources(suggestion.lines, adds).join('\n'), 'def-phrase');
        if (adds.length) addResources(item, document, position, adds);
        return item;
      });
    }),
  }, ' '));

  // Format Document (Shift+Alt+F, or on save with editor.formatOnSave): how it looks
  // (format.js), and each body in another language by VS Code's formatter for that
  // language (def-phrase.formatBodies). The languages come from every file, like the colors.
  context.subscriptions.push(vscode.languages.registerDocumentFormattingEditProvider(selector, {
    provideDocumentFormattingEdits: logged('format', async document => {
      const all = await indexes(document);
      const languages = lib.languageNames(all.map(i => i.lines.join('\n')));
      const text = textOf(document), library = format.libraryOf(await visibleTo(document, all));
      const formatted = vscode.workspace.getConfiguration('def-phrase').get('formatBodies', true)
        ? await format.formatTextWith(text, languages, library, formatBody)
        : format.formatText(text, languages, library);
      if (formatted === text) return [];
      const whole = new vscode.Range(0, 0, document.lineCount, 0);
      return [vscode.TextEdit.replace(whole, formatted)];
    }),
  }));

  context.subscriptions.push(vscode.languages.registerDocumentLinkProvider(selector, {
    provideDocumentLinks(document) {
      const links = [];
      for (let n = 0; n < document.lineCount; n++) {
        for (const [start, end, target] of lib.findLinks(document.lineAt(n).text, document.uri.fsPath)) {
          links.push(new vscode.DocumentLink(new vscode.Range(n, start, n, end), vscode.Uri.file(target)));
        }
      }
      return links;
    },
  }));
}

function watchProblems(context) {
  const diagnostics = vscode.languages.createDiagnosticCollection('def-phrase compiler');
  context.subscriptions.push(diagnostics);
  const fixesOf = new Map(); // uri + line + message -> the resources that fix it
  const keyOf = (uri, line, message) => `${uri}\n${line}\n${message}`;
  const check = logged('compiler problems', async document => {
    const file = document.uri.fsPath;
    if (document.languageId !== 'def-phrase' || document.uri.scheme !== 'file' || document.isDirty || !vscode.workspace.isTrusted) return;
    const compiler = compilerOf(file);
    if (!compiler) return;
    const old = await notReady(document, compiler);
    const problem = old ? { file: '', line: 0, message: old, fixes: [] } : await inTurn(() => new Promise(done => {
      // exit 1 is "there is an error", with the record on stdout; any other failure says nothing
      require('child_process').execFile(compiler, ['problems', file], { cwd: pathNode.dirname(file), timeout: FIRST_USE, maxBuffer: 4e6 }, (error, output, errors) => {
        if (error && error.code !== 1) log.appendLine(`problems of ${file}: ${errors || error}`);
        done(error && error.code !== 1 ? null : lib.parseProblems(output));
      });
    }));
    if (!problem) { diagnostics.delete(document.uri); return; }
    // an error in another file (a library) is shown at the top of this one, naming where it is
    const here = !problem.file || lib.asOpened(pathNode.resolve(pathNode.dirname(file), problem.file)) === lib.asOpened(file);
    const line = here && problem.line >= 0 ? Math.min(problem.line, document.lineCount - 1) : 0;
    const message = here ? problem.message : `${problem.file}, line ${problem.line + 1}: ${problem.message}`;
    const text = document.lineAt(line).text, indent = text.length - text.trimStart().length;
    const range = here && problem.to && indent + problem.to <= text.length ? new vscode.Range(line, indent + problem.from, line, indent + problem.to) : new vscode.Range(line, 0, line, text.length);
    const error = new vscode.Diagnostic(range, message, vscode.DiagnosticSeverity.Error);
    error.source = 'def-phrase';
    diagnostics.set(document.uri, [error]);
    if (here) fixesOf.set(keyOf(document.uri, line, message), problem.fixes); else fixesOf.delete(keyOf(document.uri, line, message));
  });
  // What an app waits for is one message with the button that does it, once: packages not fetched, or a compiler older
  // than they are for, which is given back as the problem.
  const asked = new Set();
  const once = async (key, message, button, act) => {
    if (asked.has(key)) return;
    asked.add(key);
    if (await vscode.window.showInformationMessage(message, button, 'Not now') === button) await act();
  };
  async function notReady(document, compiler) {
    const app = lib.packageFolder(document.uri.fsPath);
    if (!app) return null;
    const name = pathNode.basename(app), missing = lib.missingPackages(app);
    if (missing.length) {
      once(`${app} ${missing}`, `def-phrase: ${name} uses ${missing.length === 1 ? 'a package that is' : `${missing.length} packages that are`} not on this computer yet. Until then its words cannot be explained.`, 'Fetch them',
        () => vscode.commands.executeCommand('def-phrase.installAndCheck', document.uri.toString(), app)).catch(error => log.appendLine(String(error)));
      return null;
    }
    const needed = lib.neededCompiler(app);
    if (!needed) return null;
    const mine = /v\d+\.\d+\.\d+(?![-\w])/.exec(await versionOf(compiler)); // one built from its source is not a version
    if (!mine || !isNewer(needed, mine[0])) return null;
    const message = `${name} is for def-phrase ${needed} or newer, and this one is ${mine[0]}`;
    once(`${app} ${needed}`, `def-phrase: ${message} (${compiler}).`, INSTALL_IT, installCompiler).catch(error => log.appendLine(String(error)));
    return `${message}: install the newer one (${compiler})`;
  }
  checkOpen = () => { for (const open of vscode.workspace.textDocuments) check(open); };
  const timers = new Map();
  const later = document => { // a saved file is checked once a moment after the save
    clearTimeout(timers.get(document.uri.toString()));
    timers.set(document.uri.toString(), setTimeout(() => check(document), 300));
  };
  context.subscriptions.push(
    vscode.languages.registerCodeActionsProvider({ language: 'def-phrase' }, {
      provideCodeActions(document, range, actions) {
        const out = [];
        for (const diagnostic of actions.diagnostics) {
          const fixes = fixesOf.get(keyOf(document.uri, diagnostic.range.start.line, diagnostic.message)) || [];
          const adding = (title, uses) => {
            const at = lib.useInsertion(textOf(document), uses);
            const fix = new vscode.CodeAction(title, vscode.CodeActionKind.QuickFix);
            fix.diagnostics = [diagnostic];
            fix.isPreferred = uses.length === fixes.length;
            fix.edit = new vscode.WorkspaceEdit();
            fix.edit.insert(document.uri, new vscode.Position(at.line, at.character), at.text);
            out.push(fix);
          };
          // the compiler names every resource the file needs: all in one go
          if (fixes.length > 1) adding(`Add the ${fixes.length} resources: ${fixes.join(', ')}`, fixes);
          for (const use of fixes) adding(`Add the resource \`${use}\``, [use]);
        }
        for (const diagnostic of actions.diagnostics) { // a package not fetched yet: install, then check again
          const missing = diagnostic.source === 'def-phrase' && /is not installed: run `def-phrase install ([^`]+)`/.exec(diagnostic.message);
          if (!missing) continue;
          const install = new vscode.CodeAction('Install the packages', vscode.CodeActionKind.QuickFix);
          install.diagnostics = [diagnostic];
          install.isPreferred = true;
          install.command = { command: 'def-phrase.installAndCheck', title: 'Install the packages', arguments: [document.uri.toString(), missing[1]] };
          out.push(install);
        }
        for (const diagnostic of actions.diagnostics) { // a chapter package.txt does not list: the compiler says how it is added
          const unlisted = diagnostic.source === 'def-phrase' && /is not listed in package\.txt: `def-phrase add (.+) (\S+)`/.exec(diagnostic.message);
          if (!unlisted) continue;
          const add = new vscode.CodeAction(`Add \`${unlisted[2]}\` to package.txt`, vscode.CodeActionKind.QuickFix);
          add.diagnostics = [diagnostic];
          add.isPreferred = true;
          add.command = { command: 'def-phrase.installAndCheck', title: add.title, arguments: [document.uri.toString(), unlisted[1], unlisted[2]] };
          out.push(add);
        }
        for (const diagnostic of actions.diagnostics) {
          if (diagnostic.source !== 'def-phrase' || /is not installed|is not listed in package\.txt/.test(diagnostic.message)) continue;
          const word = new vscode.CodeAction('Make a new word for this line with Copilot…', vscode.CodeActionKind.QuickFix);
          word.diagnostics = [diagnostic];
          word.command = { command: 'def-phrase.makeWord', title: 'Make a new word for this line with Copilot…', arguments: [{ uri: document.uri.toString(), line: diagnostic.range.start.line, problem: diagnostic.message }] };
          out.push(word);
          const write = new vscode.CodeAction('Write this line another way (with Copilot, when signed in)…', vscode.CodeActionKind.QuickFix);
          write.diagnostics = [diagnostic];
          write.command = { command: 'def-phrase.writeLine', title: 'Write this line another way…', arguments: [{ uri: document.uri.toString(), line: diagnostic.range.start.line, problem: diagnostic.message }] };
          out.push(write);
        }
        if (!range.isEmpty && range.start.line === range.end.line && document.getText(range).trim()) { // a part selected: a word for it
          const part = new vscode.CodeAction(`Make a word for \`${document.getText(range).trim()}\` with Copilot…`, vscode.CodeActionKind.RefactorRewrite);
          part.command = { command: 'def-phrase.makeWordForPart', title: 'Make a word for the selection with Copilot…', arguments: [{ uri: document.uri.toString(), line: range.start.line, start: range.start.character, end: range.end.character }] };
          out.push(part);
        }
        return out;
      },
    }, { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix, vscode.CodeActionKind.RefactorRewrite] }),
    vscode.commands.registerCommand('def-phrase.installAndCheck', command('install packages', async (uri, folder, chapter) => { // with CHAPTER: adds it to package.txt first
      const document = vscode.workspace.textDocuments.find(d => d.uri.toString() === uri);
      const file = document ? document.uri.fsPath : folder;
      const compiler = compilerOf(file);
      if (!compiler) return noCompiler();
      const done = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: chapter ? `def-phrase: adding ${chapter} to ${pathNode.basename(folder)}` : `def-phrase: installing the packages of ${pathNode.basename(folder)}` },
        () => run(compiler, chapter ? ['add', folder, chapter] : ['install', folder], folder));
      if (done.error) {
        log.appendLine(`${chapter ? `adding ${chapter} to` : 'install of'} ${folder}: ${done.errors || done.error}`);
        return vscode.window.showErrorMessage(`def-phrase: ${chapter ? `adding ${chapter}` : 'install'} failed: ${(done.errors || String(done.error)).trim().split('\n').pop()}`);
      }
      forgetAll(); // what files see may have changed
      checkOpen();
    })),
    vscode.workspace.onDidOpenTextDocument(later),
    vscode.workspace.onDidSaveTextDocument(later),
    vscode.workspace.onDidCloseTextDocument(document => {
      diagnostics.delete(document.uri);
      if (document.languageId === 'def-phrase') forgetAll(); // what was typed in it may not be saved
    }),
  );
  vscode.workspace.textDocuments.forEach(later);
}

// ---- running programs and managing an app's packages, with your def-phrase compiler

const childProcess = require('child_process');
const fsNode = require('fs');
const pathNode = require('path');

// Runs the compiler in a terminal, in the folder cwd, once for each list of arguments: one terminal per
// name, and a new run replaces the old one, so a program that still waits for input never takes the next
// command as its input.
function terminal(name, cwd, file, ...commands) {
  const compiler = compilerOf(file);
  if (!compiler) return noCompiler();
  for (const old of vscode.window.terminals) if (old.name === name) old.dispose();
  const made = vscode.window.createTerminal({ name, cwd });
  made.show();
  for (const args of commands) made.sendText(lib.typedLine(vscode.env.shell, [compiler, ...args]));
  return undefined;
}

// A command: what goes wrong is shown, and written to the def-phrase output.
function command(name, run) {
  return async (...args) => {
    try { return await run(...args); } catch (error) {
      log.appendLine(`${name} failed: ${error && error.stack || error}`);
      vscode.window.showErrorMessage(`def-phrase: ${name} failed: ${error && error.message || error}`);
      return undefined;
    }
  };
}

// The compiler: the def-phrase.compiler setting, else the one built beside the file (def-phrase, for
// working on it), else the one on the PATH.
const compilerOf = file => lib.compilerFor(file || currentFile(), (vscode.workspace.getConfiguration('def-phrase').get('compiler') || '').trim());
const INSTALL_IT = 'Install def-phrase…';
async function noCompiler() {
  if (await vscode.window.showErrorMessage('def-phrase: the def-phrase compiler was not found. Install it, or set `def-phrase.compiler` to yours.', INSTALL_IT) === INSTALL_IT) await installCompiler();
}

// Installs the compiler with its own install line, in a terminal, once the user has seen the line and says so.
// What is open is read with it as soon as it is there.
let checkOpen = () => {}; // set by watchProblems
async function installCompiler() {
  const { line, shell, folder, does } = lib.INSTALL;
  const go = 'Run it in a terminal', how = 'How to install it myself';
  const choice = await vscode.window.showInformationMessage('Install def-phrase?', { modal: true, detail: `This line runs in a terminal, where you see what it does:\n\n${line}\n\n${does}\n\nIt goes in ${folder}. Run it again for a newer version.` }, go, how);
  if (choice === how) return vscode.env.openExternal(vscode.Uri.parse('https://github.com/Pedram-A-Keyvani/def-phrase#install'));
  if (choice !== go) return undefined;
  const name = 'def-phrase: install', file = lib.installedCompiler();
  const made = () => { try { return fsNode.statSync(file).ctimeMs; } catch { return 0; } };
  const before = made();
  for (const old of vscode.window.terminals) if (old.name === name) old.dispose();
  const place = vscode.window.createTerminal({ name, cwd: require('os').homedir(), ...(shell ? { shellPath: shell } : {}) });
  place.show();
  place.sendText(line);
  const until = Date.now() + 30 * 60000;
  while (Date.now() < until && !place.exitStatus) { // closed: it was stopped, or it is done
    await new Promise(done => setTimeout(done, 1000));
    if (!made() || made() === before) continue;
    const version = await new Promise(done => childProcess.execFile(file, ['--version'], { timeout: 20000 }, (error, output) => done(error ? null : output.trim())));
    if (!version) continue; // still being written
    listings.clear();
    forgetAll();
    checkOpen();
    const used = compilerOf(currentFile());
    if (used !== file) return vscode.window.showWarningMessage(`${version} is installed, but the extension uses another one: ${used || 'what `def-phrase.compiler` says, which is not there'}.`);
    const start = 'New app…';
    if (await vscode.window.showInformationMessage(`${version} is installed, and the extension uses it.`, start) === start) await vscode.commands.executeCommand('def-phrase.newApp');
    return undefined;
  }
  return undefined;
}
const currentFile = () => {
  const editor = vscode.window.activeTextEditor;
  return editor && editor.document.uri.scheme === 'file' ? editor.document.uri.fsPath : pathNode.join(require('os').homedir(), 'x.def');
};

// Whether the compiler can be run; at the first .def file of a start, once, says how to get it.
async function needCompiler(context) {
  const found = compilerOf(currentFile());
  if (found) return;
  const version = context.extension.packageJSON.version;
  if (context.globalState.get('def-phrase.dontAskSetUp') === version) return;
  const choose = 'I have it: choose the file…', never = "Don't ask again";
  const choice = await vscode.window.showInformationMessage('def-phrase: to run programs and read them the way the compiler does, the extension needs the def-phrase compiler.', INSTALL_IT, choose, 'Not now', never);
  if (choice === INSTALL_IT) await installCompiler();
  else if (choice === choose) {
    const picked = await vscode.window.showOpenDialog({ canSelectFiles: true, canSelectFolders: false, openLabel: 'This is def-phrase' });
    if (picked && picked.length) await vscode.workspace.getConfiguration('def-phrase').update('compiler', picked[0].fsPath, vscode.ConfigurationTarget.Global);
  } else if (choice === never) context.globalState.update('def-phrase.dontAskSetUp', version);
}

// package.txt and package.sum: hover says what a line means and where its package is; Ctrl+click
// goes to the start file or to the package; completion offers the line words
function registerPackageFiles(context) {
  const selector = { language: 'def-package' };
  const wordOf = (document, position) => lib.packageWordAt(document.lineAt(position.line).text, position.character, lib.bookOver(document.getText().split(/\r?\n/), position.line));
  const placeOf = (file, word) => {
    const target = lib.packageTarget(file, word);
    if (!target || !fsNode.existsSync(target)) return null;
    if (!fsNode.statSync(target).isDirectory()) return target;
    for (const candidate of ['package.txt']) if (fsNode.existsSync(pathNode.join(target, candidate))) return pathNode.join(target, candidate);
    return lib.filesIn(target)[0] || null;
  };
  context.subscriptions.push(vscode.languages.registerHoverProvider(selector, {
    provideHover: logged('package hover', (document, position) => {
      const file = document.uri.fsPath;
      const word = wordOf(document, position);
      if (!word) return undefined;
      const range = new vscode.Range(position.line, word.start, position.line, word.end);
      const text = new vscode.MarkdownString();
      if (word.help) text.appendMarkdown(word.help);
      else if (word.kind === 'address' || word.kind === 'chapter') {
        const target = lib.packageTarget(file, word);
        const said = word.kind === 'chapter' ? `a chapter of \`${word.book.address}\`: \`${word.book.name}/${word.value}\` under \`resources\``
          : word.line[0] === 'replace' ? 'replaced by a folder' : `called \`${word.line[0]}\` here${word.line[3] ? '' : ', its chapters in the lines under it'}`;
        text.appendMarkdown(`**${word.value}**: ${said}\n\n`);
        text.appendMarkdown(target && fsNode.existsSync(target) ? `Kept in \`${target}\`.` : 'Not installed: run `def-phrase install`.');
      } else if (word.kind === 'name') {
        text.appendMarkdown(`**${word.value}**: what this app calls \`${word.line[2]}\`: ${word.line[3] ? `\`${word.value}\` under \`resources\` brings in all its files, and \`${word.value}/FILE\` one` : `\`${word.value}/CHAPTER\` under \`resources\` brings in a chapter of it`}.`);
      } else if (word.kind === 'version' && word.line[0] === 'needs') {
        text.appendMarkdown(`**${word.value}**: the oldest def-phrase this is for.`);
      } else if (word.kind === 'version') {
        text.appendMarkdown(`**${word.value}**: a version: a tag of the git repository, with the chapter's name before it (\`lists/${word.value}\`) when it is one of a chapter.`);
      } else if (word.kind === 'file') {
        const target = lib.packageTarget(file, word);
        text.appendMarkdown(target && fsNode.existsSync(target) ? `**${word.value}**: where the program starts.` : `**${word.value}**: there is no such file.`);
      } else if (word.kind === 'folder') {
        const target = lib.packageTarget(file, word);
        text.appendMarkdown(target && fsNode.existsSync(target) ? `**${word.value}**: ${word.line[0] === 'replace' ? `the folder used instead of \`${word.line[1]}\`` : 'another app of this repository, whose chapters are used as they are'}.` : `**${word.value}**: there is no such folder.`);
      }
      return new vscode.Hover(text, range);
    }),
  }));
  context.subscriptions.push(vscode.languages.registerDefinitionProvider(selector, {
    provideDefinition: logged('package definition', (document, position) => {
      const word = wordOf(document, position);
      const target = word && placeOf(document.uri.fsPath, word);
      return target ? new vscode.Location(vscode.Uri.file(target), new vscode.Position(0, 0)) : undefined;
    }),
  }));
  context.subscriptions.push(vscode.languages.registerCompletionItemProvider(selector, {
    provideCompletionItems: logged('package completion', (document, position) => {
      const before = document.lineAt(position.line).text.slice(0, position.character);
      if (/^\s*\w*$/.test(before)) {
        return ['start', 'needs', 'from', 'replace'].map(word => {
          const item = new vscode.CompletionItem(word, vscode.CompletionItemKind.Keyword);
          item.documentation = new vscode.MarkdownString(lib.PACKAGE_HELP[word]);
          return item;
        });
      }
      if (/^[\w-]+\s+\w*$/.test(before) && !/^(start|replace|needs)\s/.test(before)) return [new vscode.CompletionItem('from', vscode.CompletionItemKind.Keyword)];
      return undefined;
    }),
  }));
}

function registerCommands(context) {
  const fileOf = uri => (uri && uri.fsPath) || (vscode.window.activeTextEditor && vscode.window.activeTextEditor.document.uri.fsPath);
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.run', command('run', async uri => {
    const file = fileOf(uri);
    if (!file || !file.endsWith('.def')) return vscode.window.showInformationMessage('Open a .def file to run it.');
    const document = vscode.workspace.textDocuments.find(d => d.uri.fsPath === file);
    if (document && document.isDirty) await document.save();
    // a file of an app runs the app (its package.txt's start file); a library's file is not a program
    const folder = lib.appFolder(file);
    const target = lib.startOf(folder) ? folder : file;
    if (!compilerOf(file)) return noCompiler();
    // `def-phrase run` never fetches: packages the app needs and does not have yet are installed first
    const missing = lib.missingPackages(folder);
    const install = 'Install and run';
    if (missing.length && await vscode.window.showInformationMessage(`def-phrase: this app needs ${missing.join(', ')}, which is not installed yet.`, install, 'Not now') !== install) return;
    terminal('def-phrase: ' + pathNode.basename(target), folder, file, ...(missing.length ? [['install', folder]] : []), ['run', target]);
  })));
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.installCompiler', command('install def-phrase', installCompiler)));
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.checkForUpdates', logged('check for updates', () => checkForUpdates(context, true))));

  // an app's packages: the commands of the compiler, in a terminal where their answers show
  const appOfFile = () => {
    const file = fileOf();
    return file && file.endsWith('.def') ? lib.appFolder(file) : null;
  };
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.newApp', command('new app', async () => {
    const parent = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, openLabel: 'Make the app in here' });
    if (!parent || !parent.length) return;
    const name = await vscode.window.showInputBox({ prompt: 'The name of the app', placeHolder: 'my-app', validateInput: v => /^[A-Za-z0-9][\w.-]*$/.test(v) ? null : 'letters, digits, - _ and .' });
    if (!name) return;
    terminal('def-phrase new', parent[0].fsPath, null, ['new', name]);
  })));
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.addPackage', command('add package', async () => {
    const app = appOfFile();
    if (!app) return vscode.window.showInformationMessage('Open a .def file of the app first.');
    const what = await vscode.window.showInputBox({ prompt: `Add a chapter or a package to ${pathNode.basename(app)}: its name or address, and @VERSION for another than the newest`, placeHolder: 'lib/random, or github.com/someone/words/shapes@v1.2.0' });
    if (!what) return;
    terminal('def-phrase add', app, null, ['add', app, what]);
  })));
  // a window with a color picker for every color, in dark and light themes, and a reset button each
  let colorPanel;
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.pickColors', logged('pick colors', async () => {
    if (colorPanel) return colorPanel.reveal();
    colorPanel = vscode.window.createWebviewPanel('defPhraseColors', 'def-phrase colors', vscode.ViewColumn.Beside, { enableScripts: true });
    colorPanel.onDidDispose(() => { colorPanel = undefined; });
    const config = () => vscode.workspace.getConfiguration('def-phrase.colors');
    const state = () => Object.keys(palette.colors.dark).map(name => ({
      name, label: palette.labels[name],
      dark: colorOf('dark', name), light: colorOf('light', name),
      darkDefault: palette.colors.dark[name], lightDefault: palette.colors.light[name],
    }));
    const send = () => colorPanel && colorPanel.webview.postMessage({ rows: state() });
    colorPanel.webview.onDidReceiveMessage(async message => {
      const target = vscode.ConfigurationTarget.Global;
      if (message.reset === 'all') {
        for (const mode of ['dark', 'light']) for (const name of Object.keys(palette.colors[mode])) await config().update(`${mode}.${name}`, undefined, target);
      } else if (message.reset) {
        await config().update(message.reset, undefined, target);
      } else if (message.set && /^#[0-9a-fA-F]{6}$/.test(message.value)) {
        await config().update(message.set, message.value.toUpperCase(), target);
      }
      send();
    });
    const nonce = String(Math.random()).slice(2);
    colorPanel.webview.html = `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'">
<style>
body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); padding: 1em 2em; }
table { border-collapse: collapse; } td, th { padding: 4px 14px 4px 0; text-align: left; font-weight: normal; }
th { color: var(--vscode-descriptionForeground); }
input[type=color] { width: 44px; height: 26px; border: 1px solid var(--vscode-widget-border, #888); background: none; padding: 0; }
button { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); border: 0; padding: 3px 10px; cursor: pointer; }
button:disabled { opacity: .35; cursor: default; }
code { font-family: var(--vscode-editor-font-family); }
</style></head><body>
<h2>def-phrase colors</h2>
<p><button id="all">Reset all</button></p>
<table id="t"></table>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
const table = document.getElementById('t');
const initial = ${JSON.stringify({ rows: state() }).replace(/</g, '\\u003c')};
const cell = (row, mode) => {
  const shown = /^#[0-9a-fA-F]{6}$/.test(row[mode]) ? row[mode] : row[mode + 'Default'];
  const value = row[mode], same = value.toLowerCase() === row[mode + 'Default'].toLowerCase();
  return '<td><input type="color" value="' + shown.toLowerCase() + '" data-set="' + mode + '.' + row.name + '"></td>'
    + '<td><button data-reset="' + mode + '.' + row.name + '"' + (same ? ' disabled' : '') + '>Reset</button></td>';
};
const render = data => {
  table.innerHTML = '<tr><th></th><th>Dark themes</th><th></th><th>Light themes</th><th></th></tr>'
    + data.rows.map(row => '<tr><td>' + row.label + '</td>' + cell(row, 'dark') + cell(row, 'light') + '</tr>').join('');
};
render(initial);
window.addEventListener('message', event => {
  if (event.data.rows) render(event.data);
});
table.addEventListener('change', event => { if (event.target.dataset.set) vscode.postMessage({ set: event.target.dataset.set, value: event.target.value }); });
table.addEventListener('click', event => { if (event.target.dataset.reset) vscode.postMessage({ reset: event.target.dataset.reset }); });
document.getElementById('all').addEventListener('click', () => vscode.postMessage({ reset: 'all' }));
vscode.postMessage({});
</script></body></html>`;
    send();
  })));
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.resetColors', logged('reset colors', async () => {
    const config = vscode.workspace.getConfiguration('def-phrase.colors');
    for (const mode of ['dark', 'light']) {
      for (const name of Object.keys(palette.colors[mode])) {
        await config.update(`${mode}.${name}`, undefined, vscode.ConfigurationTarget.Global);
      }
    }
    vscode.window.showInformationMessage('def-phrase: the colors are back to the defaults.');
  })));
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.installPackages', command('install packages', async () => {
    const app = appOfFile();
    if (!app) return vscode.window.showInformationMessage('Open a .def file of the app first.');
    terminal('def-phrase install', app, null, ['install', app]);
  })));
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.writeLine', command('write a line', writeLine)));
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.writeFromPlan', command('write from a plan', writeFromPlan)));
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.addSkills', command('add the skills', () => addSkillsHere(context))));
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.chooseModel', command('choose the Copilot model', chooseModel)));
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.writePlanHere', command('write the plan', writePlanHere)));
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.writePlanBlock', command('write the plan', writePlanBlock)));
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.defineWord', command('define the word', defineWord)));
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.makeWord', command('make a word', makeWord)));
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.makeWordForPart', command('make a word', args => makeWord(args))));
  // a comment is plain lines with --- under them: Ctrl+/ puts it there, or takes it away
  context.subscriptions.push(vscode.commands.registerCommand('def-phrase.toggleComment', command('comment the lines', async () => {
    const editor = vscode.window.activeTextEditor;
    if (!editor || editor.document.languageId !== 'def-phrase') return;
    const { document, selection } = editor;
    const from = selection.start.line, to = selection.isEmpty ? from + 1 : selection.end.line + (selection.end.character ? 1 : 0);
    const lines = textOf(document).split(/\r?\n/);
    const edits = lib.toggleComment(lines, from, Math.max(to, from + 1));
    await editor.edit(change => {
      for (const edit of edits) {
        if (edit.remove) change.delete(document.lineAt(edit.line).rangeIncludingLineBreak);
        else if (edit.line < document.lineCount) change.insert(new vscode.Position(edit.line, 0), edit.insert + '\n');
        else change.insert(document.lineAt(document.lineCount - 1).range.end, '\n' + edit.insert);
      }
    });
  })));

  // what a plan can do, where one is written or a program is about to be: over a plan written as comments
  // at the end of the file, and in a file with only its `resources` (setting "def-phrase.planLens")
  const lensesChanged = new vscode.EventEmitter();
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => { if (event.affectsConfiguration('def-phrase.planLens')) lensesChanged.fire(); }));
  context.subscriptions.push(vscode.languages.registerCodeLensProvider({ language: 'def-phrase' }, {
    onDidChangeCodeLenses: lensesChanged.event,
    provideCodeLenses: document => {
      if (!vscode.workspace.getConfiguration('def-phrase').get('planLens', true)) return [];
      return lib.planLenses(textOf(document).split('\n')).flatMap(lens => {
        const at = new vscode.Range(lens.line, 0, lens.line, 0);
        if (lens.start) return [new vscode.CodeLens(at, { title: '$(sparkle) Write from a plan…', command: 'def-phrase.writeFromPlan', arguments: [{ uri: document.uri.toString(), from: lens.line, to: lens.line }] })];
        const target = { uri: document.uri.toString(), from: lens.block.from, to: lens.block.to, indent: lens.block.indent };
        return [
          new vscode.CodeLens(at, { title: '$(sparkle) Write this plan', tooltip: 'def-phrase plan writes its lines in its place', command: 'def-phrase.writePlanBlock', arguments: [target] }),
          new vscode.CodeLens(at, { title: 'Open in the plan panel', tooltip: 'A card for each step: its lines checked, and other phrases', command: 'def-phrase.writeFromPlan', arguments: [target] }),
        ];
      });
    },
  }));
}

// ---- writing a line from words: the compiler's finder writes it as the phrases say it, and a
// language model of VS Code (GitHub Copilot's, when it is signed in) is told every phrase and
// writes it as meant. Each line is tried with the compiler before it is offered.

const run = (compiler, args, cwd) => new Promise(done =>
  childProcess.execFile(compiler, args, { cwd, timeout: 30000, maxBuffer: 8e6 }, (error, output, errors) => done({ error, output, errors })));

let trialNumber = 0; // a fresh trial file for each compiler check, so checks running at once do not share one

// Whether LINES read in place of lines from..to of the document: the file with them is checked by the
// compiler beside it (so it finds the same packages). null when they read, else what it said.
async function tryLines(compiler, document, from, to, lines, indent, uses) {
  const file = document.uri.fsPath, folder = pathNode.dirname(file);
  const made = lib.withLines(textOf(document), from, to, lines, indent, uses);
  const trial = pathNode.join(folder, `.${pathNode.basename(file, '.def')}-try-${process.pid}-${++trialNumber}.def`);
  fsNode.writeFileSync(trial, made.text);
  try {
    const { error, output } = await run(compiler, ['problems', '--json', trial], folder);
    if (!error) return { made, error: null, fixes: [] };
    const problem = lib.parseProblems(output);
    if (!problem) return { made, error: 'the compiler could not check it', fixes: [] };
    // an error after the new lines is not theirs: they read
    if (problem.line >= made.first + made.count) return { made, error: null, fixes: [] };
    return { made, error: problem.message, fixes: problem.fixes || [] };
  } finally {
    try { fsNode.unlinkSync(trial); } catch { /* gone already */ }
  }
}

// LINES read in place when unrelated lines above them do not: the lines above that the compiler stops
// on are blanked in the trial, so a completion on a later line still gets checked while editing.
async function readingLines(compiler, document, from, to, lines, indent, uses, token) {
  const file = document.uri.fsPath, folder = pathNode.dirname(file);
  const made = lib.withLines(textOf(document), from, to, lines, indent, uses);
  const rows = made.text.split('\n');
  let moved = false;
  const trial = pathNode.join(folder, `.${pathNode.basename(file, '.def')}-reading-${process.pid}-${++trialNumber}.def`);
  try {
    for (let blanked = 0; blanked < 20; blanked++) {
      if (token && token.isCancellationRequested) return null;
      fsNode.writeFileSync(trial, rows.join('\n'));
      const { error, output } = await run(compiler, ['problems', '--json', trial], folder);
      if (!error) return { made, error: null, uses: [...uses], fixes: [] };
      const problem = lib.parseProblems(output);
      if (!problem) return { made, error: 'the compiler could not check it', uses: [...uses], fixes: [] };
      if (problem.line >= made.first + made.count) return { made, error: null, uses: [...uses], fixes: [] };
      if (problem.line < made.first) {
        // the line right over them, which may only be no line to be under: they are read as far in as it is
        const over = /^\s*/.exec(rows[problem.line])[0].length, further = indent.length - over;
        if (!moved && further > 0 && rows.slice(problem.line + 1, made.first).every(l => !l.trim())) {
          for (let n = made.first; n < made.first + made.count; n++) rows[n] = rows[n].slice(further);
          moved = true;
        } else rows[problem.line] = '';
        continue;
      }
      return { made, error: problem.message, uses: [...uses], fixes: problem.fixes || [] };
    }
    return { made, error: 'the compiler could not check it', uses: [...uses], fixes: [] };
  } finally {
    try { fsNode.unlinkSync(trial); } catch { /* gone already */ }
  }
}

// LINES read in place with the resources the compiler says they need, added a round at a time.
// { uses, error, made }; null when TOKEN was cancelled.
async function withNeededUses(compiler, document, from, to, lines, indent, uses, token) {
  const wanted = [...new Set((uses || []).filter(Boolean))];
  let tried;
  for (let round = 0; round < 4; round++) {
    tried = await readingLines(compiler, document, from, to, lines, indent, wanted, token);
    if (!tried) return null;
    if (!tried.error) return tried;
    const more = (tried.fixes || []).filter(use => !wanted.includes(use));
    if (!more.length) return tried;
    wanted.push(...more);
  }
  return tried;
}

// The page on the language and its phrases for a model (`def-phrase index --models`), read once for each
// set of libraries: again only when the app's package files change, or another compiler is set
const guides = new Map();
async function languageGuide(compiler, file) {
  let root = pathNode.dirname(file);
  while (!fsNode.existsSync(pathNode.join(root, 'package.txt')) && pathNode.dirname(root) !== root) root = pathNode.dirname(root);
  const read = name => { try { return fsNode.readFileSync(pathNode.join(root, name), 'utf8'); } catch { return ''; } };
  const key = [compiler, root, read('package.txt'), read('package.sum')].join('\0');
  if (!guides.has(key)) {
    const made = run(compiler, ['index', '--models', file], pathNode.dirname(file)).then(r => r.output || '');
    guides.set(key, made);
    made.then(page => { if (!page.trim()) guides.delete(key); }, () => guides.delete(key));
  }
  return guides.get(key);
}

// A cancellation token under BASE that the extension can cancel too (`cancel()`), for a model
// request left behind when the line typed changes.
function modelToken(base) {
  let cancelled = false;
  const listeners = new Set();
  const token = {
    get isCancellationRequested() { return cancelled || !!(base && base.isCancellationRequested); },
    onCancellationRequested(listener) {
      if (token.isCancellationRequested) { listener(); return { dispose() {} }; }
      listeners.add(listener);
      return { dispose: () => listeners.delete(listener) };
    },
    cancel() {
      if (cancelled) return;
      cancelled = true;
      for (const listener of [...listeners]) { try { listener(); } catch { /* gone */ } }
      listeners.clear();
    },
  };
  if (base && typeof base.onCancellationRequested === 'function') {
    try { base.onCancellationRequested(token.cancel); } catch { /* no listener there */ }
  }
  return token;
}

// What MODEL answers PROMPT: a text, or the turns of a conversation so far ({ user } or { model }), after
// GUIDE, the page on the language, when there is one: the same first turn every time
async function askModel(model, prompt, token, guide = '') {
  const turns = typeof prompt === 'string' ? [{ user: prompt }] : prompt;
  const messages = [...(guide ? [vscode.LanguageModelChatMessage.User(guide)] : []),
    ...turns.map(turn => (turn.model !== undefined ? vscode.LanguageModelChatMessage.Assistant(turn.model) : vscode.LanguageModelChatMessage.User(turn.user)))];
  const response = await model.sendRequest(messages, {}, token);
  let text = '';
  for await (const part of response.text) text += part;
  // what it answered, as it answered, in the def-phrase output: to see what was made of it
  log.appendLine(`${model.name || model.id || 'Copilot'} answered, ${new Date().toLocaleTimeString()}:\n${text.trimEnd()}\n`);
  return text;
}

// ARGS: { uri, line, problem: what the compiler said of it } from a quick fix on a line that does not read; else the cursor's line or selection
async function writeLine(args) {
  const editor = vscode.window.activeTextEditor;
  const document = args && args.uri ? await vscode.workspace.openTextDocument(vscode.Uri.parse(args.uri)) : editor && editor.document;
  if (!document || document.languageId !== 'def-phrase') return vscode.window.showInformationMessage('Open a .def file first.');
  if (!vscode.workspace.isTrusted) return vscode.window.showInformationMessage('def-phrase: writing a line runs the compiler, which needs a trusted workspace.');
  const file = document.uri.fsPath;
  const compiler = compilerOf(file);
  if (!compiler) return noCompiler();
  // the lines to replace: the quick fix's, the selection's, else the cursor's (none when it is empty)
  let from, to;
  if (args && Number.isInteger(args.line)) from = args.line, to = args.line + 1;
  else {
    const selection = editor.selection;
    from = selection.start.line, to = selection.isEmpty ? from + 1 : selection.end.line + (selection.end.character ? 1 : 0);
  }
  const written = textOf(document, new vscode.Range(from, 0, Math.max(from, to - 1), document.lineAt(Math.max(from, to - 1)).text.length));
  const indent = /^\s*/.exec(document.lineAt(from).text)[0];
  const request = await vscode.window.showInputBox({
    prompt: 'What should the line do? Plain words; a sentence or a paragraph',
    value: written.split('\n').filter(l => !lib.MARKS.test(l)).join('\n').trim(), // a comment's words, without its marks
    placeHolder: 'add 3 to the list and then say the sum of it',
  });
  if (!request) return;
  if (document.isDirty) await document.save();
  if (!written.trim()) to = from; // an empty line: the lines go before it
  const folder = pathNode.dirname(file);
  const options = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'def-phrase: writing the line', cancellable: true }, async (progress, token) => {
    const out = [];
    progress.report({ message: 'the phrase finder' });
    const found = lib.usableFindLines(request, lib.parseFind((await run(compiler, ['find', request, file], folder)).output || ''));
    let finder = null;
    if (found.length) {
      const uses = [...new Set(found.flatMap(f => f.uses))];
      const tried = await tryLines(compiler, document, from, to, found.map(f => f.text), indent, uses);
      finder = { by: 'phrase finder', lines: found.map(f => f.text), uses, error: tried.error, made: tried.made };
      out.push(finder);
    }
    const models = await copilotModels();
    if (!models.length) return out;
    progress.report({ message: models[0].name || 'Copilot' });
    if ((!found.length || (finder && finder.error)) && !token.isCancellationRequested) {
      const all = await indexes(document);
      const candidates = lib.findCandidates(file, all);
      if (candidates.length) {
        try {
          const reply = await askModel(models[0], lib.phrasePickPrompt({ typed: request, candidates }), token);
          if (!token.isCancellationRequested) {
            for (const hit of lib.phrasesFromReply(reply, candidates, request)) {
              const line = lib.lineWithPhrase(request, hit.phrase, lib.phraseDefinition(hit, all));
              const read = await withNeededUses(compiler, document, from, to, [line], indent, hit.use ? [hit.use] : [], token);
              if (!read || read.error) continue;
              const uses = read.uses.filter(use => !lib.resourceNames(textOf(document)).includes(use));
              if (finder && finder.error) out.splice(out.indexOf(finder), 1); // the finder line that does not read is no match
              out.unshift({ by: 'phrase meaning', lines: [line], uses, error: null, made: read.made });
              return out;
            }
          }
        } catch (error) {
          log.appendLine(`the language model (finding phrases): ${error && error.message || error}`);
        }
      }
    }
    const guide = await languageGuide(compiler, file);
    const text = textOf(document).split('\n');
    text.splice(from, to - from, '');
    const tried = [];
    for (let attempt = 0; attempt < 3 && !token.isCancellationRequested; attempt++) {
      let reply;
      try {
        const before = args && args.problem && written.trim() ? { lines: written.split('\n'), error: args.problem } : null;
        reply = await askModel(models[0], lib.writePrompt({ request, file: pathNode.basename(file), text: text.join('\n'), line: from, index: '', found, tried, before }), token, guide);
      } catch (error) {
        log.appendLine(`the language model: ${error && error.message || error}`);
        break;
      }
      const lines = lib.linesFromReply(reply);
      if (!lines.length) break;
      const result = await tryLines(compiler, document, from, to, lines, indent, []);
      if (!result.error) { out.unshift({ by: models[0].name || 'Copilot', lines, uses: [], error: null, made: result.made }); break; }
      tried.push({ lines, error: result.error });
      if (attempt === 2) out.push({ by: models[0].name || 'Copilot', lines, uses: [], error: result.error, made: result.made });
    }
    return out;
  });
  if (!options || !options.length) return vscode.window.showInformationMessage(`def-phrase: no line was found for "${request}". \`def-phrase find\` with other words may find it.`);
  const picked = await vscode.window.showQuickPick(options.map(o => ({
    label: (o.error ? '$(warning) ' : '$(check) ') + lib.apartFromResources(o.lines).rest.map(l => l.trim()).join('  ⏎  '),
    description: [o.by, [...o.uses, ...lib.apartFromResources(o.lines).uses].join(', ')].filter(Boolean).join(' · adds '),
    detail: o.error ? `does not read: ${o.error}` : 'reads',
    option: o,
  })), { placeHolder: 'The lines to write (checked by the compiler)' });
  if (!picked) return;
  const edit = editTo(document, picked.option.made.text);
  await vscode.workspace.applyEdit(edit);
}

// ---- writing from a plan: `def-phrase plan --json` writes each step of a plan in plain words as lines,
// and a panel shows a card for each step: its lines, which can be changed, whether the compiler reads
// them in the file, and the phrases closest to it. The lines go where the plan was selected, or at the cursor.

// What the compiler says of FILE's folder with TEXT as the file: null when it reads, else the problem.
async function problemWith(compiler, file, text) {
  const folder = pathNode.dirname(file);
  const trial = pathNode.join(folder, `.${pathNode.basename(file, '.def')}-plan-${process.pid}.def`);
  fsNode.writeFileSync(trial, text);
  try {
    const { error, output } = await run(compiler, ['problems', '--json', trial], folder);
    if (!error) return null;
    return lib.parseProblems(output) || { line: -1, message: 'the compiler could not check it' };
  } finally {
    try { fsNode.unlinkSync(trial); } catch { /* gone already */ }
  }
}

// Whether each step's lines read where they go: the draft is checked, and a step the compiler stops at
// is told what it said and made comments, so the steps after it are checked too.
// { statuses: for each step null (it reads), what is wrong, or undefined (nothing to check), note }
async function checkPlan(compiler, target, steps, comments) {
  const document = await vscode.workspace.openTextDocument(target.uri);
  const work = lib.asChecked(steps).map(step => ({ ...step, commented: false, describe: step.text.trim() ? step.describe : '' })); // a new word still to describe is checked as a comment, or with the model's body
  const statuses = steps.map(step => (step.use && step.text.trim() ? null : undefined));
  let note = '';
  for (let round = 0; round <= steps.length; round++) {
    const made = lib.withSteps(textOf(document), target.from, target.to, work, target.indent, comments);
    const problem = await problemWith(compiler, target.uri.fsPath, made.text);
    if (!problem) break;
    const step = lib.stepOfProblem(made.owners, made.first, problem.line);
    if (step < 0 || work[step].commented) {
      if (problem.line >= 0 && problem.line < made.first) note = `the file has a problem above: ${problem.message}`;
      else if (problem.line < 0) note = problem.message;
      break; // a problem after the lines is not theirs
    }
    statuses[step] = problem.message;
    work[step].commented = true;
  }
  return { statuses, note };
}

// Ctrl+Space on a plan written as comments: the plan written as lines in its place (a step no phrase says
// stays a comment), and the plan in the panel. undefined when the cursor is on no plan, so the other suggestions are listed.
// An edit of DOCUMENT that makes it TEXT, a line at a time: the lines that stay are not touched, so the
// cursor, folds and what is selected stay where they are, and only what changed is shown as changed
function editTo(document, text) {
  const edit = new vscode.WorkspaceEdit(), was = textOf(document);
  for (const change of lib.changesOf(was, text))
    edit.replace(document.uri, new vscode.Range(change.start.line, change.start.character, change.end.line, change.end.character), change.text);
  return edit;
}

// What an item that writes nothing in place replaces, and is matched with: the word typed before the cursor,
// as it is. VS Code shows an item only when it matches that word: one with nothing to match is hidden after typing.
function keptAsTyped(document, position) {
  const word = document.getWordRangeAtPosition ? document.getWordRangeAtPosition(position) : undefined;
  const start = word && word.start.character < position.character ? word.start : position;
  const range = new vscode.Range(start, position), typed = start === position ? '' : document.getText(range);
  return { insertText: typed, range, filterText: typed };
}

async function planCompletions(document, position, token) {
  const block = lib.planBlockAt(textOf(document).split('\n'), position.line);
  if (!block) return undefined;
  const file = document.uri.fsPath;
  const compiler = compilerOf(file);
  if (!compiler) return undefined;
  const asked = lib.planOfBody(textOf(document).split('\n'), block.from, block.plan);
  const { output } = await planOn(compiler, file, asked);
  const drafted = lib.planLines(output || '', asked.inDef);
  if (token.isCancellationRequested) return undefined;
  const target = { uri: document.uri.toString(), from: block.from, to: block.to, indent: block.indent };
  const models = await copilotModels();
  const ai = models.length ? new vscode.CompletionItem(`Write this plan with ${models[0].name || 'Copilot'}…`, vscode.CompletionItemKind.Event) : null;
  if (ai) {
    Object.assign(ai, keptAsTyped(document, position)), ai.sortText = '\u0002';
    ai.detail = `def-phrase: ${models[0].name || 'Copilot'} works out what it means and writes it whole; the compiler checks it and runs its examples`;
    ai.documentation = new vscode.MarkdownString('It is told the language, read once from the library, and the file. The plan panel shows each new word as a `def` to describe in its body, with the body the model wrote to take, and the lines that use them. **Write into** the file writes them; describe a word in its body and **Ctrl+Space** there writes it in turn.');
    ai.command = { command: 'def-phrase.writeFromPlan', title: 'Write from a plan with Copilot', arguments: [{ ...target, copilot: true }] };
  }
  if (!drafted) return ai ? [ai] : undefined;
  const write = new vscode.CompletionItem(`Write this plan: ${drafted.steps} step${drafted.steps === 1 ? '' : 's'}${drafted.unsaid ? `, ${drafted.unsaid} no phrase says` : ''}`, vscode.CompletionItemKind.Snippet);
  Object.assign(write, keptAsTyped(document, position)), write.sortText = '\u0000', write.preselect = true;
  const adds = drafted.uses.filter(use => !lib.resourceNames(textOf(document)).includes(use));
  write.detail = 'def-phrase plan: the lines in place of the plan' + (adds.length ? ' · adds ' + adds.join(', ') : '');
  write.documentation = new vscode.MarkdownString().appendCodeblock(drafted.lines.join('\n'), 'def-phrase');
  write.command = { command: 'def-phrase.writePlanHere', title: 'Write this plan', arguments: [{ ...target, lines: drafted.lines }] };
  const panel = new vscode.CompletionItem('Open this plan in the panel…', vscode.CompletionItemKind.Event);
  Object.assign(panel, keptAsTyped(document, position)), panel.sortText = '\u0001';
  panel.detail = 'def-phrase: a card for each step, its lines checked, and other phrases to use';
  panel.command = { command: 'def-phrase.writeFromPlan', title: 'Write from a plan', arguments: [target] };
  return ai ? [write, panel, ai] : [write, panel];
}

// Ctrl+Space on a new word a plan proposed, the `def PHRASE` line in the comment of a step no phrase says:
// the def written over the program, the step its body to say how, and the line that uses it in place of the comment.
function defineCompletions(document, position) {
  const made = lib.defineNewWord(textOf(document).split('\n'), position.line);
  if (!made) return [];
  const item = new vscode.CompletionItem(`Define ${made.phrase}`, vscode.CompletionItemKind.Snippet);
  Object.assign(item, keptAsTyped(document, position)), item.sortText = '\u0000', item.preselect = true;
  item.detail = 'def-phrase: the def over the program, and its line in place of this comment';
  item.documentation = new vscode.MarkdownString('With Copilot signed in, it writes the body too, and the compiler checks it. Else, write in its body how it is worked out, in words (`the weight divided by the height squared`), and **Ctrl+Space** there writes its lines.');
  item.command = { command: 'def-phrase.defineWord', title: 'Define it', arguments: [{ uri: document.uri.toString(), text: made.text, phrase: made.phrase }] };
  return [item];
}

// Ctrl+Space on a line the compiler does not read: make a new word for it, as the quick fix does
function wordCompletions(document, position) {
  const problem = vscode.languages.getDiagnostics(document.uri)
    .find(d => d.source === 'def-phrase' && d.range.start.line === position.line && !/is not installed|is not listed in package\.txt/.test(d.message));
  if (!problem || !document.lineAt(position.line).text.trim()) return [];
  const item = new vscode.CompletionItem('Make a new word for this line with Copilot', vscode.CompletionItemKind.Snippet);
  Object.assign(item, keptAsTyped(document, position)), item.sortText = '\u0000', item.preselect = true;
  item.detail = 'def-phrase: a def for what the line says, over the program, and the line written with it';
  item.documentation = new vscode.MarkdownString(`The compiler says: ${problem.message}\n\nCopilot is told every phrase, the file and this; the compiler checks what it makes, and it is shown before it is written.`);
  item.command = { command: 'def-phrase.makeWord', title: 'Make a new word', arguments: [{ uri: document.uri.toString(), line: position.line, problem: problem.message }] };
  return [item];
}

// ARGS: { uri, line, problem } from a quick fix on a line that does not read: the language model of VS Code
// (GitHub Copilot's) makes a word for what it says, with its comment, over the program, and writes the line
// with it. The compiler checks them, up to three tries with what it said; they are shown before they are written.
async function makeWord(args) {
  if (!args || !args.uri) { // from the menu: the part selected, on one line
    const editor = vscode.window.activeTextEditor;
    const selection = editor && editor.selection;
    if (!selection || selection.isEmpty || selection.start.line !== selection.end.line) return vscode.window.showInformationMessage('def-phrase: select the part of a line to make a word for (`POINT1 x`), on one line.');
    args = { uri: editor.document.uri.toString(), line: selection.start.line, start: selection.start.character, end: selection.end.character };
  }
  const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(args.uri));
  if (!vscode.workspace.isTrusted) return vscode.window.showInformationMessage('def-phrase: making a word runs the compiler, which needs a trusted workspace.');
  const file = document.uri.fsPath, folder = pathNode.dirname(file);
  const compiler = compilerOf(file);
  if (!compiler) return noCompiler();
  const models = await copilotModels();
  if (!models.length) return vscode.window.showInformationMessage('def-phrase: making a word needs GitHub Copilot, signed in. Without it, write what the line does as a comment and Ctrl+Space there: a step no phrase says gets a new word to define.');
  const name = models[0].name || 'Copilot';
  const from = args.line, to = args.line + 1;
  const written = document.lineAt(from).text, indent = /^\s*/.exec(written)[0];
  const part = args.end > args.start ? written.slice(args.start, args.end).trim().replace(/\s*[.?:;]$/, '') : ''; // a part of the line: only it is written with the word
  if (args.end > args.start && !part) return vscode.window.showInformationMessage('def-phrase: select the words to make a word for.');
  const what = part ? `\`${part}\`` : 'the line';
  // a part: you say first how it is written with the word, and the word's line; Copilot writes its comment and body
  let call = '', said = '';
  if (part) {
    call = ((await vscode.window.showInputBox({
      title: `def-phrase: ${part} with a new word`, value: part,
      prompt: `How \`${part}\` is written with a new word: its words, and the values as the line has them (\`x of POINT1\` for \`POINT1 x\`)`,
    })) || '').trim();
    if (!call || call === part) return;
    const line = ((await vscode.window.showInputBox({
      title: 'def-phrase: the new word', value: `def ${lib.phraseOfCall(call, part)}`,
      prompt: 'Its line: `def` and its phrase, its places in capitals for the values it is given',
      validateInput: value => lib.wordLineProblem(value) || undefined,
    })) || '').trim();
    if (!line) return;
    said = line.replace(/^def\s+/, '');
  }
  // One answer is taken and written at once (Ctrl+Z takes it back): what of it does not read is left as a comment
  // of its own words, to write or to ask for again.
  const done = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `def-phrase: ${name} makes a word for ${what}`, cancellable: true }, async (progress, token) => {
    const guide = await languageGuide(compiler, file);
    const text = textOf(document).split('\n');
    text.splice(from, 1, indent);
    const tried = [];
    let word = null;
    for (let attempt = 0; attempt < 2 && !word && !token.isCancellationRequested; attempt++) { // asked again only when it wrote no word
      let reply;
      try {
        const asked = part ? lib.partBodyPrompt({ phrase: said, part, call, tried })
          : lib.wordPrompt({ written: written.trim(), problem: args.problem, file: pathNode.basename(file), text: text.join('\n'), line: from, index: '', tried });
        reply = await askModel(models[0], asked, token, guide);
      } catch (failed) {
        log.appendLine(`the language model: ${failed && failed.message || failed}`);
        return { error: 'it gave no answer' };
      }
      if (part) { // its line is yours, and the part is written as you said; the rest of the line as it is
        const def = lib.defFromReply(reply, said);
        word = def.body.some(l => l.trim()) ? { uses: def.uses, comment: def.comment, def: [`def ${said}`, ...def.aliases, ...def.body.map(l => (l ? '    ' + l : l))], lines: [lib.withPart(written, args.start, args.end, call).trim()] } : null;
      } else word = lib.wordFromReply(reply, textOf(document).split(/\r?\n/));
      if (!word) tried.push({ lines: lib.linesFromReply(reply), error: part ? 'it wrote no body' : 'it wrote no `def` with lines that use it' });
    }
    if (!word) return { error: part ? 'it wrote no body' : 'it wrote no `def` with lines that use it' };
    let made = lib.withWord(textOf(document), from, to, word, indent).text;
    // the word's lines are checked; with a part, the line it is in is yours, and need not read yet
    const ours = new Set([...word.comment, ...word.def, ...(part ? [] : word.lines)].map(l => l.trim()).filter(Boolean)), left = [];
    for (let checks = 0; checks < 20; checks++) {
      const problem = await problemWith(compiler, file, made);
      if (!problem || !ours.has((made.split('\n')[problem.line] || '').trim())) break; // the file's own lines are its own
      const use = problem.fixes.find(fix => !lib.resourceNames(made).includes(fix));
      if (use) { // the resource it needs, added rather than the part left out
        made = lib.withUses(made, [use]);
        continue;
      }
      const rewritten = lib.withRewrites(made, problem.rewrites.filter(r => ours.has((made.split('\n')[r.line] || '').trim())).length === problem.rewrites.length ? problem.rewrites : []);
      if (rewritten) { // the lines as the compiler writes them, its places in capitals, rather than the part left out
        for (const { line } of problem.rewrites) ours.delete((made.split('\n')[line] || '').trim());
        made = rewritten;
        for (const { line } of problem.rewrites) ours.add(made.split('\n')[line].trim());
        continue;
      }
      const commented = lib.asComment(made, problem.line);
      if (commented.text === made) break;
      left.push({ part: commented.removed, said: problem.message });
      made = commented.text;
    }
    return { word, made, left };
  });
  if (!done) return;
  if (!done.made) return vscode.window.showInformationMessage(`def-phrase: ${name} made no word for ${what}${done.error ? `: ${done.error}` : ''}. "Write this line another way…" asks it for the line alone.`);
  const edit = editTo(document, done.made);
  await vscode.workspace.applyEdit(edit);
  const phrase = done.word.def[0].trim();
  vscode.window.showInformationMessage(done.left.length
    ? `def-phrase: ${name} wrote \`${phrase}\` for ${what}; ${done.left.length > 1 ? `${done.left.length} parts do not read and are` : 'a part does not read and is'} left as a comment of its own words, to write or ask for again: ${done.left.map(l => `\`${l.part}\` (${l.said})`).join('; ')}. Ctrl+Z takes it all back.`
    : part ? `def-phrase: ${name} wrote \`${phrase}\` for ${what}, and the compiler reads the word. Check that it does what you mean (Ctrl+Z takes it back).`
    : `def-phrase: ${name} wrote \`${phrase}\` for the line, and the compiler reads it. Check that it does what you mean (Ctrl+Z takes it back).`);
}

// A new word written over the program (ARGS: { uri, text, phrase }), then, by the language model of VS Code
// (GitHub Copilot's, when it is signed in), its comment with an example and its body in place of the plan in it.
// The plan's remarks on the values go with it. The compiler reads it, and the example is run, up to three tries.
async function defineWord(args) {
  if (args.text) await writeText(args);
  const models = await copilotModels();
  if (!models.length || !vscode.workspace.isTrusted) return;
  const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(args.uri));
  const file = document.uri.fsPath, folder = pathNode.dirname(file);
  const compiler = compilerOf(file);
  if (!compiler) return;
  const name = models[0].name || 'Copilot';
  const done = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `def-phrase: ${name} writes \`${args.phrase}\``, cancellable: true }, async (progress, token) => {
    const lines = textOf(document).split('\n');
    const header = lines.indexOf(`def ${args.phrase}`);
    const block = header >= 0 ? lib.planBlockAt(lines, header + 1) : null;
    if (!block) return null;
    const guide = await languageGuide(compiler, file);
    const text = [...lines.slice(0, header), '', ...lines.slice(block.to)].join('\n');
    const remarks = lib.remarksOf(lines);
    const tried = [];
    let error = '';
    for (let attempt = 0; attempt < 3 && !token.isCancellationRequested; attempt++) {
      let reply;
      try {
        reply = await askModel(models[0], lib.bodyPrompt({ phrase: args.phrase, step: block.plan, remarks, file: pathNode.basename(file), text, line: header, index: '', tried }), token, guide);
      } catch (failed) {
        log.appendLine(`the language model: ${failed && failed.message || failed}`);
        return { error: 'it gave no answer' };
      }
      const def = lib.defFromReply(reply, args.phrase);
      if (!def.body.some(l => l.trim())) return { error: 'it wrote no lines' };
      const answer = lib.withResources([...def.comment, `def ${args.phrase}`, ...def.aliases, ...def.body.map(l => (l ? '    ' + l : l))], def.uses);
      const made = lib.withDefinition(textOf(document), header, block.from, block.to, def);
      const problem = await problemWith(compiler, file, made.text);
      if (problem) {
        error = problem.message;
        tried.push({ lines: answer, error });
        continue;
      }
      const example = lib.exampleOf(def.comment), saying = lib.sayingFor(file);
      if (!example || !saying) return { made, def };
      const said = await runExample(compiler, file, lib.exampleProgram(made.text, made.header, example.line, saying));
      if (said.error === undefined && lib.sameValue(said.output, example.gives)) return { made, def, example };
      error = said.error !== undefined ? `its example \`${example.line}\` does not run: ${said.error}` : `its example \`${example.line}\` gives ${said.output}, not ${example.gives}`;
      tried.push({ lines: answer, error });
    }
    return { error };
  });
  if (!done) return;
  if (done.made) {
    const edit = editTo(document, done.made.text);
    await vscode.workspace.applyEdit(edit);
    const body = done.def.body.filter(l => l.trim()).map(l => l.trim()).join('; ');
    return vscode.window.showInformationMessage(`def-phrase: ${name} wrote \`${args.phrase}\` as ${body}${done.example ? `, and its example \`${done.example.line}\` gives ${done.example.gives}` : ''}. Check that it works it out as you mean (Ctrl+Z takes it back).`);
  }
  vscode.window.showInformationMessage(`def-phrase: ${name}'s \`${args.phrase}\` does not read${done.error ? ` (${done.error})` : ''}: say in its body how it is worked out, in words, and Ctrl+Space there writes its lines.`);
}

// The steps of a plan just written that no phrase says, and no new word is proposed for: each written as it
// is, when the compiler reads it so, else by the language model of VS Code (GitHub Copilot's, when there are
// MODELS) from its words. The compiler checks each, up to three tries with what it said; a step it does not
// read stays a comment.
async function writeUnsaid(document, models) {
  const file = document.uri.fsPath, folder = pathNode.dirname(file);
  const compiler = compilerOf(file);
  const steps = lib.unsaidSteps(textOf(document).split('\n'));
  if (!compiler || !steps.length || !vscode.workspace.isTrusted) return;
  const name = models.length ? models[0].name || 'Copilot' : '';
  const written = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `def-phrase: writing the steps no phrase says${name ? ` (${name})` : ''}`, cancellable: true }, async (progress, token) => {
    let text = textOf(document);
    const out = [];
    const guide = models.length ? await languageGuide(compiler, file) : '';
    for (const step of steps) {
      if (token.isCancellationRequested) break;
      const tryLines = async lines => {
        const made = lib.withLines(text, step.from, step.to, lines, step.indent);
        return { made, problem: await problemWith(compiler, file, made.text) };
      };
      let got = await tryLines([step.step]);
      let lines = [step.step], by = 'as written';
      const tried = [{ lines, error: got.problem && got.problem.message }];
      for (let attempt = 0; got.problem && models.length && attempt < 3 && !token.isCancellationRequested; attempt++) {
        const rows = text.split('\n');
        rows.splice(step.from, step.to - step.from, step.indent);
        let reply;
        try {
          reply = await askModel(models[0], lib.writePrompt({ request: step.step, file: pathNode.basename(file), text: rows.join('\n'), line: step.from, index: '', found: [], tried }), token, guide);
        } catch (failed) {
          log.appendLine(`the language model: ${failed && failed.message || failed}`);
          break;
        }
        lines = lib.linesFromReply(reply);
        if (!lines.length) break;
        got = await tryLines(lines), by = name;
        tried.push({ lines, error: got.problem && got.problem.message });
      }
      if (got.problem) continue;
      text = got.made.text;
      out.push(`\`${step.step}\` ${by === 'as written' ? 'reads as written' : `as ${lib.apartFromResources(lines).rest.map(l => l.trim()).join('; ')} (${by})`}`);
    }
    return { text, out };
  });
  if (!written || !written.out.length) return;
  const edit = editTo(document, written.text);
  await vscode.workspace.applyEdit(edit);
  vscode.window.showInformationMessage(`def-phrase: the steps no phrase says are written: ${written.out.join('; ')}. Check that they do what you mean (Ctrl+Z takes them back).`);
}

// What the language model of VS Code (GitHub Copilot's) writes for PLAN at TARGET, said as one says it: the
// whole program, each new word whole. One conversation, after the page on the language: the compiler checks
// the lines and every new word's example is run, and what went wrong is said back, up to three tries. The
// steps show each new word to describe, with the model's body to take. { steps } or { error }
async function copilotPlan(target, plan) {
  const models = await copilotModels();
  if (!models.length) return { error: 'Copilot is not signed in: sign in to GitHub Copilot in VS Code, or write the plan without it.' };
  const document = await vscode.workspace.openTextDocument(target.uri);
  const file = target.uri.fsPath, name = models[0].name || 'Copilot';
  const guide = await languageGuide(target.compiler, file);
  const rows = textOf(document).split('\n');
  const inDef = lib.defAround(rows, target.from);
  rows.splice(target.from, target.to - target.from, target.indent);
  const turns = [ // the page's requests, asked and answered, show what an answer is; then this one
    ...lib.requestsOf(guide).flatMap(shown => [{ user: `# Write\n${shown.request}` }, { model: '```def\n' + shown.program + '```' }]),
    { user: lib.requestPrompt({ request: plan, file: pathNode.basename(file), text: rows.join('\n'), line: target.from, inDef }) }];
  const token = new vscode.CancellationTokenSource().token;
  // One answer is taken: a program is not written whole in one go. What of it does not read is left as a
  // comment saying what the compiler said, for the person to write, or to ask for again.
  let reply = '', made = [];
  for (let attempt = 0; attempt < 2 && !made.length; attempt++) { // asked again only when it wrote no lines
    try {
      reply = await askModel(models[0], turns, token, guide);
    } catch (failed) {
      log.appendLine(`the language model: ${failed && failed.message || failed}`);
      return { error: `${name} gave no answer: ${failed && failed.message || failed}` };
    }
    turns.push({ model: reply });
    made = lib.requestSteps(lib.requestFromReply(reply), inDef ? `the body of ${inDef}` : 'the program', !!inDef);
    if (!made.length) turns.push({ user: 'You wrote no lines. Write them, in one ```def block.' });
  }
  if (!made.length) return { error: `${name} wrote no lines of def-phrase. Say the plan in other words, or choose another model (def-phrase: Choose the Copilot model…).` };
  const label = inDef ? `the body of ${inDef}` : 'the program';
  let answer = lib.requestFromReply(reply), steps = made, note = '';
  const left = [];
  for (let checks = 0; checks < 30; checks++) {
    const whole = lib.withSteps(textOf(document), target.from, target.to, lib.asChecked(steps), target.indent);
    const problem = await problemWith(target.compiler, file, whole.text);
    if (!problem) break;
    const ours = problem.line >= whole.first && problem.line < whole.first + whole.count;
    if (!ours) { // another word is still to describe, or the rest of the file: the compiler stops there
      note = `checked as far as the compiler goes: ${problem.message}`;
      break;
    }
    const use = problem.fixes.find(fix => !answer.uses.includes(fix));
    if (use) { // the resource it needs, added rather than the part left out
      answer = { ...answer, uses: [...answer.uses, use] };
      steps = lib.requestSteps(answer, label, !!inDef);
      continue;
    }
    const region = whole.text.split('\n').slice(whole.first, whole.first + whole.count).join('\n'); // the answer as checked
    const rewritten = lib.withRewrites(region, problem.rewrites.map(r => ({ ...r, line: r.line - whole.first })), 0, whole.count);
    if (rewritten) { // the lines as the compiler writes them, its places in capitals, rather than the part left out
      answer = lib.requestFromReply('```def\n' + lib.withResources(rewritten.split('\n'), answer.uses).join('\n') + '\n```');
      steps = lib.requestSteps(answer, label, !!inDef);
      continue;
    }
    const commented = lib.asComment(region, problem.line - whole.first);
    if (commented.text === region) break;
    left.push({ part: commented.removed, said: problem.message });
    answer = lib.requestFromReply('```def\n' + lib.withResources(commented.text.split('\n'), answer.uses).join('\n') + '\n```');
    steps = lib.requestSteps(answer, label, !!inDef);
  }
  const wrong = left.length ? '' : await examplesWrong(target.compiler, file, lib.withSteps(textOf(document), target.from, target.to, lib.asChecked(steps), target.indent).text, answer.words);
  if (left.length) note = `${left.length > 1 ? `${left.length} parts did not read and are` : 'A part did not read and is'} left as a comment of its own words, a plan to write or to ask for again: ${left.map(l => `\`${l.part}\` (${l.said})`).join('; ')}`;
  else if (wrong) note = `${wrong}: the comment over it may say another value`;
  return { steps, note };
}

// What is wrong with the examples of WORDS in TEXT, the file beside FILE: '' when each gives what it says
async function examplesWrong(compiler, file, text, words) {
  const saying = lib.sayingFor(file);
  for (const word of saying ? words : []) {
    const example = lib.exampleOf(word.comment);
    if (!example) continue;
    const said = await runExample(compiler, file, lib.wordsProgram(text, example.line, saying)); // a word may use the others
    if (said.error !== undefined) return `the example \`${example.line}\` does not run: ${said.error}`;
    if (!lib.sameValue(said.output, example.gives)) return `the example \`${example.line}\` gives ${said.output}, not ${example.gives}`;
  }
  return '';
}

// The language models of GitHub Copilot in VS Code, the one `def-phrase.copilotModel` names first, else as
// Copilot lists them. None when Copilot is not signed in.
async function copilotModels() {
  try {
    const models = vscode.lm && vscode.lm.selectChatModels ? await vscode.lm.selectChatModels({ vendor: 'copilot' }) : [];
    return Array.isArray(models) ? lib.modelsInOrder(models, vscode.workspace.getConfiguration('def-phrase').get('copilotModel') || '') : [];
  } catch {
    return [];
  }
}

// The skills for writing def-phrase put in the open folder, for Copilot's agent and Claude Code
async function addSkillsHere(context) {
  const folders = vscode.workspace.workspaceFolders || [];
  if (!folders.length) return vscode.window.showInformationMessage('def-phrase: open a folder first: the skills go in it.');
  const folder = folders.length === 1 ? folders[0]
    : await vscode.window.showWorkspaceFolderPick({ placeHolder: 'The folder to put the skills in' });
  if (!folder) return;
  const skills = lib.skillsIn(context.extensionPath);
  const written = lib.addSkills(skills, folder.uri.fsPath);
  for (const file of written) log.appendLine(`wrote ${file}`);
  const names = skills.map(skill => skill.name).join(', ');
  vscode.window.showInformationMessage(written.length
    ? `def-phrase: the skills ${names} are in .github/skills and .claude/skills, for Copilot's agent and Claude Code.`
    : `def-phrase: the skills ${names} are there already, as they are now.`);
}

// The Copilot model def-phrase asks, chosen from a list: kept in `def-phrase.copilotModel`
async function chooseModel() {
  const models = await copilotModels();
  if (!models.length) return vscode.window.showInformationMessage('def-phrase: Copilot is not signed in: sign in to GitHub Copilot in VS Code first.');
  const picked = await vscode.window.showQuickPick(models.map((model, n) => ({
    label: model.name || model.id, description: n ? model.family : `${model.family} · asked now`,
    detail: model.maxInputTokens ? `reads ${model.maxInputTokens.toLocaleString()} tokens` : undefined, id: model.id,
  })), { title: 'def-phrase: the Copilot model to write def-phrase', placeHolder: 'Any model: the language page and its requests say how' });
  if (!picked) return;
  await vscode.workspace.getConfiguration('def-phrase').update('copilotModel', picked.id, vscode.ConfigurationTarget.Global);
  vscode.window.showInformationMessage(`def-phrase: Copilot's ${picked.label} writes def-phrase from now on.`);
}

// What PROGRAM says when it runs, beside FILE: { output: its last line } or { error }
async function runExample(compiler, file, program) {
  const folder = pathNode.dirname(file);
  const trial = pathNode.join(folder, `.${pathNode.basename(file, '.def')}-example-${process.pid}.def`);
  fsNode.writeFileSync(trial, program);
  try {
    const { error, output } = await run(compiler, ['run', trial], folder);
    if (error) return { error: (output || String(error)).trim().split('\n')[0] };
    return { output: (output || '').trim().split('\n').pop() || '' };
  } finally {
    try { fsNode.unlinkSync(trial); } catch { /* gone already */ }
  }
}

// The file at ARGS.uri as ARGS.text: one edit, undone at once
async function writeText(args) {
  const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(args.uri));
  const edit = editTo(document, args.text);
  await vscode.workspace.applyEdit(edit);
}

// Ctrl+Space on the header of a def with no comment, or on the empty line over it: what `def-phrase
// describe` drafts that it does, written over it, or why there is no draft. The file is read as it is, saved or not. undefined when the cursor is over no def.
async function describeCompletions(document, position, token) {
  const target = lib.describeTargetAt(textOf(document).split('\n'), position.line);
  if (!target) return undefined;
  const file = document.uri.fsPath;
  const compiler = compilerOf(file);
  if (!compiler) return undefined;
  const folder = pathNode.dirname(file);
  const trial = pathNode.join(folder, `.${pathNode.basename(file, '.def')}-describe-${process.pid}.def`);
  fsNode.writeFileSync(trial, textOf(document));
  let output, errors;
  try {
    ({ output, errors } = await run(compiler, ['describe', '--json', String(target.header + 1), trial], folder));
  } finally {
    try { fsNode.unlinkSync(trial); } catch { /* gone already */ }
  }
  if (token.isCancellationRequested) return undefined;
  const described = lib.describedLines(output || '');
  if (!described) { // what the compiler said instead, so that Ctrl+Space says why there is no draft
    const said = `${errors || ''}\n${output || ''}`;
    const why = /no command `def-phrase describe`/.test(said) ? 'the app\'s library has no `def-phrase describe`: `def-phrase add` brings a newer one'
      : (said.trim().split('\n')[0] || 'the compiler gave no draft');
    const item = new vscode.CompletionItem('Describe this def: no draft', vscode.CompletionItemKind.Snippet);
    Object.assign(item, keptAsTyped(document, position)), item.sortText = '\u0000';
    item.detail = why;
    item.documentation = new vscode.MarkdownString(`def-phrase describe: ${why}`);
    return [item];
  }
  const item = new vscode.CompletionItem(`Describe this def: ${described.phrase}`, vscode.CompletionItemKind.Snippet);
  Object.assign(item, keptAsTyped(document, position)), item.sortText = '\u0000', item.preselect = true;
  item.detail = 'def-phrase describe: what it does, a line for each of its lines, as a comment over it';
  item.documentation = new vscode.MarkdownString().appendCodeblock(described.lines.join('\n'), 'def-phrase')
    .appendMarkdown('\nSay why it is there, and add an `Example:` when it has none.');
  item.additionalTextEdits = [vscode.TextEdit.insert(new vscode.Position(target.header, 0), (target.apart ? '\n' : '') + described.lines.join('\n') + '\n')];
  return [item];
}

// `def-phrase plan --json` of ASKED (lib.planOfBody) beside FILE: the file read as ASKED has it, saved or not
async function planOn(compiler, file, asked) {
  const folder = pathNode.dirname(file);
  const trial = pathNode.join(folder, `.${pathNode.basename(file, '.def')}-plan-${process.pid}.def`);
  fsNode.writeFileSync(trial, asked.file);
  try {
    return await run(compiler, ['plan', '--json', asked.text, trial], folder);
  } finally {
    try { fsNode.unlinkSync(trial); } catch { /* gone already */ }
  }
}

// When a plan step has no line that reads, ask the model for installed phrases that mean the
// step, and keep only lines the compiler reads in this file with the resources they need.
// The picks join the step's phrases to take: `withPhrase` writes their whole line for the step.
async function meaningPlanSteps(target, steps, open) {
  if (!vscode.workspace.isTrusted || !vscode.workspace.getConfiguration('def-phrase').get('suggestByMeaning', false)) return steps;
  if (!steps || !steps.length) return steps;
  const models = await copilotModels();
  if (!models.length) return steps;
  const checked = await checkPlan(target.compiler, target, steps, false);
  const need = steps.map((step, i) => checked.statuses[i] !== null);
  if (!need.some(Boolean)) return steps;
  const document = open || await vscode.workspace.openTextDocument(target.uri);
  const all = await indexes(document);
  const candidates = lib.findCandidates(target.uri.fsPath, all);
  if (!candidates.length) return steps;
  const token = new vscode.CancellationTokenSource().token;
  const out = steps.map(step => ({ ...step }));
  for (let i = 0; i < out.length; i++) {
    if (!need[i] || token.isCancellationRequested) continue;
    const step = out[i];
    let reply;
    try {
      reply = await askModel(models[0], lib.phrasePickPrompt({ typed: step.step, candidates }), token);
    } catch (error) {
      log.appendLine(`the language model (finding phrases for a plan): ${error && error.message || error}`);
      continue;
    }
    if (token.isCancellationRequested) break;
    const picked = lib.phrasesFromReply(reply, candidates, step.step);
    if (!picked.length) continue;
    const indent = target.indent + ' '.repeat(4 * (step.depth || 0));
    const have = new Set((step.phrases || []).map(p => String(p.phrase || '').trim().replace(/\s+/g, ' ').toLowerCase()));
    const added = [];
    for (const hit of picked) {
      if (added.length >= 5) break;
      const def = lib.phraseDefinition(hit, all);
      const line = lib.lineWithPhrase(step.step, hit.phrase, def);
      if (!line.trim()) continue;
      const read = await withNeededUses(target.compiler, document, target.from, target.to, [line], indent, hit.use ? [hit.use] : [], token);
      if (!read || read.error) continue;
      const key = hit.phrase.trim().replace(/\s+/g, ' ').toLowerCase();
      if (have.has(key) || added.some(p => p.phrase.toLowerCase() === key)) continue;
      added.push({ ...hit, line, uses: read.uses });
    }
    if (added.length) out[i] = { ...step, phrases: [...added, ...(step.phrases || [])] };
  }
  return out;
}

// A plan written as comments, written as lines in its place: ARGS { uri, from, to, indent }
async function writePlanBlock(args) {
  const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(args.uri));
  if (!vscode.workspace.isTrusted) return vscode.window.showInformationMessage('def-phrase: writing a plan runs the compiler, which needs a trusted workspace.');
  const file = document.uri.fsPath;
  const compiler = compilerOf(file);
  if (!compiler) return noCompiler();
  const block = lib.planBlockAt(textOf(document).split('\n'), args.from);
  if (!block) return vscode.window.showInformationMessage('def-phrase: there is no plan here any more.');
  if (document.isDirty) await document.save();
  const asked = lib.planOfBody(textOf(document).split('\n'), block.from, block.plan);
  const { output, errors } = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'def-phrase: writing the plan' },
    () => planOn(compiler, file, asked));
  const drafted = lib.planLines(output || '', asked.inDef);
  if (!drafted) return vscode.window.showErrorMessage(/no command `def-phrase plan`/.test(`${errors}${output}`)
    ? 'def-phrase: the app\'s library has no `def-phrase plan`: `def-phrase add` brings a newer one.' : `def-phrase plan said: ${(errors || output || '').trim()}`);
  await writePlanHere({ uri: args.uri, from: block.from, to: block.to, indent: block.indent, lines: drafted.lines });
}

// The lines a plan drafted, in place of the plan: ARGS { uri, from, to, indent, lines }
async function writePlanHere(args) {
  const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(args.uri));
  const made = lib.withLines(textOf(document), args.from, args.to, args.lines, args.indent);
  const edit = editTo(document, made.text);
  await vscode.workspace.applyEdit(edit);
  const models = await copilotModels();
  await writeUnsaid(document, models);
  // the new words it proposes, defined at once when Copilot is signed in: written over the program, by it
  if (!models.length) return;
  const done = new Set();
  for (let more = true; more;) {
    more = false;
    const lines = textOf(document).split('\n');
    for (let n = 0; n < lines.length && !more; n++) {
      const word = /^\s+def\s/.test(lines[n]) ? lib.defineNewWord(lines, n) : null;
      if (!word || done.has(word.phrase)) continue;
      done.add(word.phrase), more = true;
      await defineWord({ uri: args.uri, text: word.text, phrase: word.phrase });
    }
  }
}

let planPanel, planTarget;
// ARGS: { uri, from, to } of a plan written as comments (from Ctrl+Space); else the selection is the plan
async function writeFromPlan(args) {
  const editor = vscode.window.activeTextEditor;
  const document = args && args.uri ? await vscode.workspace.openTextDocument(vscode.Uri.parse(args.uri)) : editor && editor.document;
  if (!document || document.languageId !== 'def-phrase') return vscode.window.showInformationMessage('Open a .def file first: the lines are written into it.');
  if (!vscode.workspace.isTrusted) return vscode.window.showInformationMessage('def-phrase: writing from a plan runs the compiler, which needs a trusted workspace.');
  const file = document.uri.fsPath;
  const compiler = compilerOf(file);
  if (!compiler) return noCompiler();
  // where the lines go: in place of the selected lines (a plan written as a comment, say), else at the cursor
  const selection = args && args.uri ? { start: { line: args.from }, end: { line: args.to, character: 0 }, isEmpty: false } : editor.selection;
  const from = selection.start.line, to = selection.isEmpty ? from : selection.end.line + (selection.end.character ? 1 : 0);
  const selected = selection.isEmpty ? '' : textOf(document).split('\n').slice(from, to).join('\n');
  const plan = selected.split('\n').filter(line => !lib.MARKS.test(line)).join('\n'); // a comment's words, without its marks
  const base = Math.min(...plan.split('\n').filter(l => l.trim()).map(l => /^\s*/.exec(l)[0].length), Infinity);
  planTarget = { uri: document.uri, from, to, indent: selection.isEmpty ? /^\s*/.exec(document.lineAt(from).text)[0] : ' '.repeat(Number.isFinite(base) ? base : 0), compiler, copilot: !!(args && args.copilot) };
  const plain = Number.isFinite(base) ? plan.split('\n').map(l => l.slice(base)).join('\n').trim() : '';
  const title = `${planTarget.copilot ? 'Plan with Copilot' : 'Plan'}: ${pathNode.basename(file)}`;
  if (planPanel) {
    planPanel.title = title;
    planPanel.reveal(vscode.ViewColumn.Beside);
    if (plain) planPanel.webview.html = page(plain);
    return;
  }
  planPanel = vscode.window.createWebviewPanel('defPhrasePlan', title, vscode.ViewColumn.Beside, { enableScripts: true, retainContextWhenHidden: true });
  planPanel.onDidDispose(() => { planPanel = undefined; });
  function page(text) {
    return require('./plan').planPage({ nonce: String(Math.random()).slice(2), cspSource: planPanel.webview.cspSource, plan: text, file: pathNode.basename(planTarget.uri.fsPath) });
  }
  const post = message => planPanel && planPanel.webview.postMessage(message);
  planPanel.webview.onDidReceiveMessage(logged('the plan panel', async message => {
    const target = planTarget, at = target.uri.fsPath;
    if (message.suggest) {
      const open = vscode.workspace.textDocuments.find(d => d.uri.toString() === target.uri.toString());
      if (open && open.isDirty) await open.save();
      if (target.copilot) {
        const written = await copilotPlan(target, message.suggest);
        return post(written.steps ? { steps: written.steps, note: written.note } : { error: written.error });
      }
      const { output, errors } = await run(target.compiler, ['plan', '--json', message.suggest, at], pathNode.dirname(at));
      const steps = lib.parsePlan(output || '');
      if (steps) {
        let offered = steps;
        try { offered = await meaningPlanSteps(target, steps, open); }
        catch (error) { log.appendLine(`the plan's phrases by meaning: ${error && error.message || error}`); }
        return post({ steps: offered });
      }
      const said = `${errors || ''}${output || ''}`.trim();
      return post({ error: /no command `def-phrase plan`/.test(said)
        ? 'The app\'s library has no `def-phrase plan`: `def-phrase add` brings a newer one.'
        : `def-phrase plan said:\n${said || 'nothing'}` });
    }
    if (message.take) return post({ taken: lib.withPhrase(message.take.step, message.take.phrase), at: message.at });
    if (message.check) return post(await checkPlan(target.compiler, target, message.check, message.comments));
    if (message.insert) {
      const document = await vscode.workspace.openTextDocument(target.uri);
      const made = lib.withSteps(textOf(document), Math.min(target.from, document.lineCount), Math.min(target.to, document.lineCount), message.insert, target.indent, message.comments);
      const edit = editTo(document, made.text);
      await vscode.workspace.applyEdit(edit);
      const shown = await vscode.window.showTextDocument(document, vscode.ViewColumn.One);
      const start = new vscode.Position(made.first, 0), end = new vscode.Position(made.first + made.count, 0);
      shown.selection = new vscode.Selection(start, end);
      shown.revealRange(new vscode.Range(start, end));
      planTarget = { ...target, from: made.first, to: made.first + made.count }; // writing again replaces them
    }
  }));
  planPanel.webview.html = page(plain);
}

function deactivate() {}

module.exports = { activate, deactivate };

// ---- updates: VS Code only updates extensions from the Marketplace, so this one looks
// at its own GitHub releases: at most once a day (or when asked), and only GitHub sees it

const RELEASES = 'https://api.github.com/repos/Pedram-A-Keyvani/def-phrase-editor/releases/latest';
const DAY = 24 * 60 * 60 * 1000;

// The one on the Marketplace says so in its package.json (build_vsix.py --marketplace): VS Code updates it.
const updatedByVSCode = context => context.extension.packageJSON.updates === 'marketplace';

// GET a URL, following redirects (a release's file is served from another host): a Buffer.
function download(url, redirects = 5) {
  const https = require('https');
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { 'User-Agent': 'def-phrase-vscode', Accept: 'application/vnd.github+json, application/octet-stream' }, timeout: 15000 }, response => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location && redirects > 0) {
        response.resume();
        return resolve(download(new URL(response.headers.location, url).toString(), redirects - 1));
      }
      if (response.statusCode !== 200) {
        response.resume();
        return reject(new Error(response.statusCode === 404 ? 'no release yet' : `GitHub answered ${response.statusCode}`));
      }
      const parts = [];
      response.on('data', part => parts.push(part));
      response.on('end', () => resolve(Buffer.concat(parts)));
    });
    request.on('timeout', () => request.destroy(new Error('GitHub did not answer')));
    request.on('error', reject);
  });
}

// Whether version a (like "0.31.0", or "v0.31.0") is newer than b.
function isNewer(a, b) {
  const parts = v => String(v).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

// At start: the extension is checked once a day, and at once after
// the extension was installed or updated (a version that hasn't run here before).
async function startChecks(context) {
  const mine = context.extension.packageJSON.version;
  const newHere = context.globalState.get('def-phrase.lastVersion') !== mine;
  context.globalState.update('def-phrase.lastVersion', mine);
  if (!vscode.workspace.getConfiguration('def-phrase').get('checkForUpdates', true)) return;
  if (!newHere && Date.now() - context.globalState.get('def-phrase.lastUpdateCheck', 0) < DAY) return;
  context.globalState.update('def-phrase.lastUpdateCheck', Date.now());
  await checkForUpdates(context, false);
}

async function checkForUpdates(context, asked) {
  if (updatedByVSCode(context)) return asked ? vscode.commands.executeCommand('workbench.extensions.action.checkForUpdates') : undefined;
  const settings = vscode.workspace.getConfiguration('def-phrase');
  context.globalState.update('def-phrase.lastUpdateCheck', Date.now());
  const mine = context.extension.packageJSON.version;
  let release;
  try {
    release = JSON.parse((await download(RELEASES)).toString('utf8'));
  } catch (error) {
    log.appendLine(`no update check: ${error.message}`);
    if (asked) vscode.window.showWarningMessage(`def-phrase couldn't look for updates: ${error.message}.`);
    return;
  }
  const latest = String(release.tag_name || '').replace(/^v/, '');
  const asset = (release.assets || []).find(a => a.name.endsWith('.vsix'));
  if (!latest || !asset || !isNewer(latest, mine)) {
    if (asked) vscode.window.showInformationMessage(`def-phrase ${mine} is the latest.`);
    return;
  }
  const update = 'Update', never = "Don't ask again";
  const choice = await vscode.window.showInformationMessage(`def-phrase ${latest} is out (you have ${mine}).`, update, 'Not now', never);
  if (choice === never) return settings.update('checkForUpdates', false, vscode.ConfigurationTarget.Global);
  if (choice !== update) return;
  try {
    const file = pathNode.join(require('os').tmpdir(), asset.name);
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Updating def-phrase to ${latest}` }, async () => {
      fsNode.writeFileSync(file, await download(asset.browser_download_url));
      await vscode.commands.executeCommand('workbench.extensions.installExtension', vscode.Uri.file(file));
    });
    const reload = 'Reload Window';
    if (await vscode.window.showInformationMessage(`def-phrase ${latest} is installed: reload the window to use it.`, reload) === reload) {
      vscode.commands.executeCommand('workbench.action.reloadWindow');
    }
  } catch (error) {
    vscode.window.showErrorMessage(`def-phrase wasn't updated: ${error.message}`);
  }
}

// ---- formatting a body in another language with VS Code's own formatter for it

// def-phrase's language names -> VS Code's language ids (the same as the coloring grammar's)
const LANGUAGE_IDS = { js: 'javascript', shell: 'shellscript', bash: 'shellscript' };
// ... and the file extension that gives a body document its language
const EXTENSIONS = { html: 'html', css: 'css', javascript: 'js', js: 'js', json: 'json', sql: 'sql',
  markdown: 'md', yaml: 'yaml', shell: 'sh', bash: 'sh' };

// Bodies being formatted, served read-only at def-phrase-body:/N.EXT: a document there is
// never an editor tab, can't be saved, and VS Code drops it when it's done.
const BODY_SCHEME = 'def-phrase-body';
const bodies = new Map();
let bodyCount = 0;

function serveBodies(context) {
  context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(BODY_SCHEME, {
    provideTextDocumentContent: uri => bodies.get(uri.path) || '',
  }));
}

// The body's text formatted by the formatter VS Code has for its language, from column 0;
// null when there is none, or it changed nothing.
async function formatBody(language, text, indent) {
  const id = LANGUAGE_IDS[language] || language;
  const path = `/${++bodyCount}.${EXTENSIONS[language] || 'txt'}`;
  bodies.set(path, text);
  try {
    let document = await vscode.workspace.openTextDocument(vscode.Uri.from({ scheme: BODY_SCHEME, path }));
    if (document.languageId !== id) document = await vscode.languages.setTextDocumentLanguage(document, id);
    const edits = await vscode.commands.executeCommand('vscode.executeFormatDocumentProvider', document.uri, { tabSize: indent, insertSpaces: true });
    if (!edits || !edits.length) return null;
    // apply the edits, last first, so the earlier offsets stay right
    let result = text;
    for (const edit of [...edits].sort((a, b) => document.offsetAt(b.range.start) - document.offsetAt(a.range.start))) {
      result = result.slice(0, document.offsetAt(edit.range.start)) + edit.newText + result.slice(document.offsetAt(edit.range.end));
    }
    return result;
  } finally {
    bodies.delete(path);
  }
}

// ---- hover and IntelliSense inside a body in another language: VS Code's own, for that
// language. The body is served as a document at def-phrase-body: (never shown, read-only):
// the whole file with everything outside the body as spaces, so every position is the
// same, and that language's providers are asked there.

async function embeddedDocument(document, position, language) {
  const lines = textOf(document).split(/\r?\n/);
  const inBody = n => n >= 0 && n < lines.length && (/^\s/.test(lines[n]) || !lines[n].trim());
  let start = position.line, end = position.line;
  while (inBody(start - 1) && !/^\S/.test(lines[start - 1])) start--;
  while (inBody(end + 1)) end++;
  const content = lines.map((line, n) => (n >= start && n <= end ? line : ' '.repeat(line.length))).join('\n');
  const path = `/${++bodyCount}.${EXTENSIONS[language] || 'txt'}`;
  bodies.set(path, content);
  const id = LANGUAGE_IDS[language] || language;
  let embedded = await vscode.workspace.openTextDocument(vscode.Uri.from({ scheme: BODY_SCHEME, path }));
  if (embedded.languageId !== id) embedded = await vscode.languages.setTextDocumentLanguage(embedded, id);
  return { embedded, done: () => bodies.delete(path) };
}

async function embeddedHover(document, position) {
  const all = await indexes(document);
  const current = all.find(i => i.file === document.uri.fsPath);
  const language = current && lib.bodyLanguageAt(current, position.line);
  if (!language) return undefined;
  const { embedded, done } = await embeddedDocument(document, position, language);
  try {
    const hovers = await vscode.commands.executeCommand('vscode.executeHoverProvider', embedded.uri, position);
    if (!hovers || !hovers.length) return undefined;
    return new vscode.Hover(hovers.flatMap(hover => hover.contents), hovers.find(hover => hover.range)?.range);
  } finally {
    done();
  }
}

async function embeddedCompletions(document, position, language, trigger) {
  const { embedded, done } = await embeddedDocument(document, position, language);
  try {
    const list = await vscode.commands.executeCommand('vscode.executeCompletionItemProvider', embedded.uri, position, trigger);
    return list ? list.items : [];
  } finally {
    done();
  }
}
