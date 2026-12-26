// A stand-in for VS Code's WorkspaceEdit, for the tests: the changes are kept, and applied to a text as VS Code does
'use strict';
class WorkspaceEdit {
  constructor() { this.changes = []; }
  replace(uri, range, text) { this.changes.push({ range, text }); }
  insert(uri, at, text) { this.changes.push({ range: { start: at, end: at }, text }); }
  // TEXT with the changes made: each range is in TEXT's places
  applied(text) {
    const starts = [0];
    for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
    const offset = at => Math.min(text.length, (at.line < starts.length ? starts[at.line] : text.length) + (at.character || 0));
    const sorted = [...this.changes].sort((x, y) => offset(y.range.start) - offset(x.range.start));
    const ends = put => text.includes('\r\n') ? put.replace(/\r?\n/g, '\r\n') : put; // what is written gets the file's own line ends
    for (const { range, text: put } of sorted) text = text.slice(0, offset(range.start)) + ends(put) + text.slice(offset(range.end));
    return text;
  }
}
module.exports = { WorkspaceEdit };
