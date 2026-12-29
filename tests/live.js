// The extension as a person has it: started on real files in a stand-in for VS Code, with the real compiler, and the
// packages of an app installed, as `def-phrase install` leaves them, not a library beside it.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const lib = require('../lib');
const { library, written } = require('./beside');

const wait = time => new Promise(done => setTimeout(done, time));
// what VS Code has that no test asks about
const anything = () => {
  const thing = new Proxy(function () {}, {
    get: (target, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing,
    apply: () => thing, construct: () => thing,
  });
  return thing;
};
const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });

class Position { constructor(line, character) { Object.assign(this, { line, character }); } }
class Range {
  constructor(a, b, c, d) {
    this.start = a instanceof Position ? a : new Position(a, b);
    this.end = a instanceof Position ? b : new Position(c, d);
  }
}
class Uri {
  constructor(file) { this.fsPath = file; this.scheme = 'file'; }
  static file(file) { return new Uri(file); }
  with() { return this; }
  toString() { return `file://${this.fsPath}`; }
}
class MarkdownString {
  constructor(value = '') { this.value = value; }
  appendMarkdown(text) { this.value += text; return this; }
  appendCodeblock(text) { this.value += `\n\`\`\`\n${text}\n\`\`\`\n`; return this; }
}
class Hover { constructor(contents, range) { Object.assign(this, { contents, range }); } }
class SemanticTokensBuilder { constructor() { this.tokens = []; } push(...token) { this.tokens.push(token); } build() { return this.tokens; } }
class EventEmitter { constructor() { this.heard = []; this.event = one => { this.heard.push(one); return { dispose() {} }; }; } fire(what) { this.heard.forEach(one => one(what)); } }
class Diagnostic { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } }

// A file as VS Code has it open. `type` changes it, `save` is what it was read as.
function opened(file) {
  let text = fs.readFileSync(file, 'utf8');
  const saved = text;
  return {
    uri: Uri.file(file), fileName: file, languageId: 'def-phrase', isDirty: false, version: 1,
    get lineCount() { return text.split('\n').length; },
    getText: () => text,
    lineAt: n => ({ text: text.split('\n')[typeof n === 'number' ? n : n.line] }),
    type(now) { text = now; this.isDirty = true; this.version++; },
    back() { text = saved; this.isDirty = false; this.version++; },
  };
}

// The app of FOLDER in a place of its own, with what its package.txt lists installed, for this process
exports.asInstalled = folder => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'def-phrase-live-')), app = path.join(home, path.basename(folder));
  process.on('exit', () => fs.rmSync(home, { recursive: true, force: true }));
  // the apps beside it are chapters it may use (`NAME from ../FOLDER`)
  for (const one of fs.readdirSync(path.dirname(folder), { withFileTypes: true }))
    if (one.isDirectory() && !one.name.startsWith('.')) fs.cpSync(path.join(path.dirname(folder), one.name), path.join(home, one.name), { recursive: true });
  const packages = process.env.DEF_PHRASE_PKG = path.join(home, '.packages');
  for (const need of lib.missingPackages(app)) {
    const [address, version] = need.split(' '), at = path.join(packages, `${address}@${version}`);
    fs.mkdirSync(path.dirname(at), { recursive: true });
    if (!fs.existsSync(at)) fs.cpSync(library, at, { recursive: true, filter: file => !/\/(?:\.[^/]*|tests)$/.test(file) });
  }
  return app;
};
// Every app beside this folder: a folder with a package.txt that starts a program
exports.apps = written.flatMap(folder => fs.readdirSync(folder).map(name => path.join(folder, name)))
  .filter(folder => { try { return /^start /m.test(fs.readFileSync(path.join(folder, 'package.txt'), 'utf8')); } catch { return false; } });

// The extension started with FILES open: { documents, hover, colors, complete, heard, problems, said, settled }
exports.start = (compiler, files) => {
  const documents = files.map(opened), providers = {}, handlers = {}, problems = new Map(), said = [];
  let last = Date.now();
  const on = name => heard => { (handlers[name] = handlers[name] || []).push(heard); return { dispose() {} }; };
  const register = kind => (selector, provider) => { if (selector.language === 'def-phrase') (providers[kind] = providers[kind] || []).push(provider); return { dispose() {} }; };
  const editors = documents.map(document => ({ document, setDecorations() {}, visibleRanges: [], selection: { active: new Position(0, 0) } }));
  const stand = deep({
    Position, Range, Uri, MarkdownString, Hover, SemanticTokensBuilder, EventEmitter, Diagnostic, DiagnosticSeverity: { Error: 0, Warning: 1, Hint: 3 },
    languages: deep({
      registerHoverProvider: register('hover'), registerDocumentSemanticTokensProvider: register('colors'), registerCompletionItemProvider: register('completions'),
      registerDefinitionProvider: register('definition'), createDiagnosticCollection: () => ({ set: (uri, list) => problems.set(uri.fsPath, list), delete: uri => problems.delete(uri.fsPath), dispose() {} }),
    }),
    window: deep({
      createOutputChannel: () => ({ appendLine: line => said.push(line), dispose() {} }), visibleTextEditors: editors, activeTextEditor: editors[0], terminals: [],
      showInformationMessage: async text => { said.push(`MESSAGE ${text}`); }, showErrorMessage: async text => { said.push(`ERROR ${text}`); },
    }),
    workspace: deep({
      textDocuments: documents, isTrusted: true, workspaceFolders: [], getWorkspaceFolder: () => undefined, findFiles: async () => [],
      getConfiguration: () => ({ get: (key, usual) => (key === 'compiler' ? compiler : key === 'checkForUpdates' ? false : usual), update: async () => {}, inspect: () => ({}) }),
      onDidChangeTextDocument: on('change'), onDidSaveTextDocument: on('save'), onDidOpenTextDocument: on('open'),
    }),
  });
  const child = require('node:child_process'), usual = child.execFile, require_ = Module.prototype.require;
  let running = 0, most = 0, runs = 0;
  child.execFile = (file, args, options, done) => {
    if (file !== compiler) return usual(file, args, options, done);
    running++, runs++, most = Math.max(most, running), last = Date.now();
    return usual(file, args, options, (...answer) => { running--, last = Date.now(); done(...answer); });
  };
  Module.prototype.require = function (name) { return name === 'vscode' ? stand : require_.apply(this, arguments); };
  delete require.cache[require.resolve('../extension')];
  try {
    require('../extension').activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '99.0.0' } }, extensionPath: path.join(__dirname, '..') });
  } finally { Module.prototype.require = require_; }
  const token = { isCancellationRequested: false, onCancellationRequested() {} };
  return {
    documents, problems, said, get most() { return most; }, get runs() { return runs; },
    hover: (document, line, column) => providers.hover[0].provideHover(document, new Position(line, column), token),
    definition: (document, line, column) => providers.definition[0].provideDefinition(document, new Position(line, column), token),
    colors: document => providers.colors[0].provideDocumentSemanticTokens(document, token),
    complete: (document, line, column) => Promise.all(providers.completions.map(one => one.provideCompletionItems(document, new Position(line, column), token, { triggerKind: 0 }))),
    // until every question to the compiler has its answer
    async settled() { do await wait(50); while (running || Date.now() - last < 700); },
    stop() { child.execFile = usual; },
  };
};
