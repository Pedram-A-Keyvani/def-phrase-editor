// Who updates the extension, with a stand-in for VS Code: node --test tests/updates.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const https = require('node:https');
const Module = require('node:module');
const anything = () => {
  const thing = new Proxy(function () {}, {
    get: (target, key) => key === Symbol.iterator ? [][Symbol.iterator].bind([]) : key === 'then' ? undefined : thing,
    apply: () => thing, construct: () => thing,
  });
  return thing;
};
const over = own => new Proxy(own, { get: (target, key) => key in target ? target[key] : anything() });
const commands = {}, ran = [];
const vscode = over({
  window: over({ showWarningMessage: async () => {}, showInformationMessage: async () => {}, activeTextEditor: undefined }),
  commands: { registerCommand: (name, run) => { commands[name] = run; return anything(); }, executeCommand: async name => { ran.push(name); } },
  workspace: over({ textDocuments: [], getConfiguration: () => ({ get: () => undefined }) }),
});
const original = Module.prototype.require;
Module.prototype.require = function (name) { return name === 'vscode' ? vscode : original.apply(this, arguments); };
const extension = require('../extension');
Module.prototype.require = original;
let asked = 0;
https.get = () => { asked++; throw new Error('no network in a test'); };
const packageJSON = { version: '0.1.0' };
extension.activate({ subscriptions: [], globalState: { get: () => undefined, update: async () => {} }, extension: { packageJSON } });

test('one from a file asks GitHub; one from the Marketplace never does, and VS Code looks', async () => {
  await commands['def-phrase.checkForUpdates']();
  assert.equal(asked, 1);
  assert.deepEqual(ran, []);
  packageJSON.updates = 'marketplace';
  await commands['def-phrase.checkForUpdates']();
  assert.equal(asked, 1);
  assert.deepEqual(ran, ['workbench.extensions.action.checkForUpdates']);
});
