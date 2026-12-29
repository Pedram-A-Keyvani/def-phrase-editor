// Hover: node --test tests/hover.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('module');

class Range {
  constructor(startLine, startCharacter, endLine, endCharacter) {
    this.start = { line: startLine, character: startCharacter };
    this.end = { line: endLine, character: endCharacter };
  }
}
class Position {
  constructor(line, character) { this.line = line; this.character = character; }
}
class MarkdownString {
  constructor() { this.parts = []; }
  appendMarkdown(value) { this.parts.push(value); return this; }
  appendCodeblock(value, language) { this.parts.push({ code: value, language }); return this; }
}
class Hover {
  constructor(contents, range) { this.contents = contents; this.range = range; }
}

test('hovering a name with a sign does not show the phrase', async () => {
  const text = [
    'language machine\n    hook define WORD\n        WORD["in c"] is true.',
    'statement NAME is set\n    hook define WORD\n        WORD["has its name"] is "NAME"',
    'statement for each NAMES in ITEMS\n    hook define WORD\n        WORD["one for each"] is "NAMES in ITEMS"',
    'machine NAME is VALUE\n        NAME is set\n    given value\n        SET(NAME, VALUE);', '',
    'machine A SIGN B\n        for each SIGN CHECK in [+ add, - sub]',
    '    given int, int, gives int',
    '        return A + B;',
    '',
    'a+b is 10',
    'say a+b',
  ].join('\n');
  const document = {
    uri: { fsPath: '/nowhere/main.def', scheme: 'file', toString: () => '/nowhere/main.def' },
    languageId: 'def-phrase', isDirty: false,
    lineCount: text.split('\n').length,
    getText: () => text,
    lineAt: line => ({ text: text.split('\n')[line] }),
  };
  const providers = [], logs = [];
  const anything = () => {
    const thing = new Proxy(function () {}, {
      get: (target, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing,
      apply: () => thing, construct: () => thing,
    });
    return thing;
  };
  const deep = object => new Proxy(object, { get: (target, key) => key in target ? target[key] : anything() });
  const stand = deep({
    Range, Position, MarkdownString, Hover,
    Uri: { file: value => ({ fsPath: value, with: () => ({ fsPath: value }) }) },
    languages: deep({
      registerHoverProvider: (selector, provider) => { providers.push(provider); return anything(); },
    }),
    window: deep({
      activeTextEditor: undefined, visibleTextEditors: [],
      createTextEditorDecorationType: () => ({ dispose: () => {} }),
      createOutputChannel: () => ({ appendLine: line => logs.push(line) }),
    }),
    workspace: deep({
      isTrusted: true, textDocuments: [document], workspaceFolders: [],
      findFiles: async () => [], getConfiguration: () => ({ get: () => '' }),
      getWorkspaceFolder: () => undefined,
      createFileSystemWatcher: () => ({ onDidChange: () => {}, onDidCreate: () => {}, onDidDelete: () => {}, dispose: () => {} }),
    }),
  });
  const original = Module.prototype.require;
  Module.prototype.require = function (name) { return name === 'vscode' ? stand : original.apply(this, arguments); };
  delete require.cache[require.resolve('../extension')];
  const extension = require('../extension');
  Module.prototype.require = original;
  extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON: { version: '0' } } });

  const hovers = await Promise.all(providers.map(provider => provider.provideHover(document, new Position(text.split('\n').length - 1, 5), {})));
  const hover = hovers.filter(Boolean).at(-1);
  if (!hover) assert.fail(`no hover came back; panel said:\n${logs.join('\n')}`);
  const content = Array.isArray(hover.contents) ? hover.contents[0] : hover.contents;
  const markdown = content.parts.map(part => typeof part === 'string' ? part : part.code).join('\n');
  assert.match(markdown, /\*\*a\+b\*\* gets its first value here:/);
  assert.doesNotMatch(markdown, /A + B/);
});
