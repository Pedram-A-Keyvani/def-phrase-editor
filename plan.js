// The plan panel's page: a box for the plan in plain words, then a card for each step with the lines
// that say it, whether the compiler reads them, and the phrases closest to it to take instead. The page
// only shows and edits; the extension runs the compiler (see writeFromPlan in extension.js).
'use strict';

// The page, with PLAN in the box. NONCE lets its one script run; CSP_SOURCE is the webview's own.
function planPage({ nonce, cspSource, plan, file }) {
  const json = value => JSON.stringify(value).replace(/</g, '\\u003c');
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'">
<style>
body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); padding: 0.5em 1.5em 5em; max-width: 60em; }
h2 { font-weight: 600; margin-bottom: 0.2em; }
.hint { color: var(--vscode-descriptionForeground); }
textarea { width: 100%; box-sizing: border-box; color: var(--vscode-input-foreground); background: var(--vscode-input-background);
  border: 1px solid var(--vscode-input-border, var(--vscode-widget-border, transparent)); padding: 6px 8px; resize: vertical; }
textarea:focus { outline: 1px solid var(--vscode-focusBorder); }
#plan { font-family: var(--vscode-font-family); min-height: 7em; }
textarea.code { font-family: var(--vscode-editor-font-family); font-size: var(--vscode-editor-font-size); min-height: 2.2em; }
button { font-family: inherit; background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground);
  border: 0; padding: 4px 12px; cursor: pointer; border-radius: 2px; }
button.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
button:hover { filter: brightness(1.1); }
button:disabled { opacity: .45; cursor: default; filter: none; }
.bar { display: flex; gap: 10px; align-items: center; margin: 8px 0 18px; flex-wrap: wrap; }
.step { border-left: 3px solid var(--vscode-widget-border, #8884); padding: 6px 0 8px 12px; margin: 0 0 12px; }
.step.reads { border-left-color: var(--vscode-testing-iconPassed, #3a3); }
.step.wrong { border-left-color: var(--vscode-editorWarning-foreground, #c90); }
.step.none { border-left-color: var(--vscode-descriptionForeground); border-left-style: dashed; }
.step.off { opacity: .5; }
.head { display: flex; gap: 8px; align-items: baseline; margin-bottom: 4px; }
.words { font-weight: 600; flex: 1; }
.status { font-size: 0.9em; white-space: nowrap; }
.status.reads { color: var(--vscode-testing-iconPassed, #3a3); }
.status.wrong { color: var(--vscode-editorWarning-foreground, #c90); white-space: normal; }
.status.none, .status.waiting { color: var(--vscode-descriptionForeground); }
code { font-family: var(--vscode-editor-font-family); background: var(--vscode-textCodeBlock-background); padding: 1px 4px; border-radius: 3px; }
.note { margin: 4px 0; color: var(--vscode-descriptionForeground); }
details { margin-top: 4px; }
summary { cursor: pointer; color: var(--vscode-textLink-foreground); }
.phrase { padding: 6px 0 6px 8px; border-bottom: 1px solid var(--vscode-widget-border, #8882); }
.phrase .top { display: flex; gap: 10px; align-items: baseline; }
.phrase .top code { flex: 0 1 auto; }
.phrase .use { color: var(--vscode-descriptionForeground); font-size: 0.9em; flex: 1; }
.phrase .does { margin-top: 2px; }
.phrase .example { color: var(--vscode-descriptionForeground); margin-top: 2px; }
footer { position: fixed; bottom: 0; left: 0; right: 0; padding: 8px 1.5em; background: var(--vscode-editor-background);
  border-top: 1px solid var(--vscode-widget-border, #8884); display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
#summary { flex: 1; }
.error { color: var(--vscode-errorForeground); white-space: pre-wrap; }
</style></head><body>
<h2>Write from a plan</h2>
<p class="hint">Say what the program does, a step to a sentence or a line. Indent a line to put it under the one above.
<code>it</code> and <code>them</code> are the last thing named.</p>
<textarea id="plan" spellcheck="true" placeholder="ask for the height and the weight&#10;the bmi is the weight divided by the height squared&#10;say the bmi rounded to 1 place&#10;if the bmi is more than 25, say too heavy&#10;otherwise say fine"></textarea>
<div class="bar"><button id="suggest" class="primary">Suggest lines</button><span class="hint">Ctrl+Enter</span><span id="busy" class="hint"></span></div>
<div id="error" class="error"></div>
<div id="steps"></div>
<footer>
  <span id="summary" class="hint"></span>
  <label><input type="checkbox" id="comments"> Keep the plan as comments</label>
  <button id="insert" class="primary" disabled>Write into ${escapeHtml(file)}</button>
</footer>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
const kept = vscode.getState(); // the panel as it was, when it is shown again for the same plan; another plan starts afresh
const state = kept && kept.asked === ${json(plan)} ? kept : { asked: ${json(plan)}, plan: ${json(plan)}, steps: [], statuses: [], note: '' };
if (${json(plan)}) state.plan = ${json(plan)}, state.steps = [], state.statuses = []; /* a plan selected anew */
const $ = id => document.getElementById(id);
const html = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const save = () => vscode.setState(state);
$('plan').value = state.plan || '';

const statusOf = (step, i) => {
  if (!step.use) return { kind: 'off', text: 'left out' };
  if (!step.text.trim() && step.define && step.describe) return { kind: 'none', text: (step.phrases.some(p => p.line) ? 'an existing phrase below may say it; or a new word: def ' : 'a new word: def ') + step.define + ', its body to describe there, then Ctrl+Space on it' };
  if (step.whole && step.text === step.skeleton) return { kind: 'none', text: state.statuses[i] === null ? 'to describe in its body, then Ctrl+Space there; the program reads with the body below' : state.statuses[i] === undefined ? 'checking…' : '⚠ ' + state.statuses[i] };
  if (!step.text.trim()) return { kind: 'none', text: 'no phrase says this yet' };
  const status = state.statuses[i];
  if (status === undefined) return { kind: 'waiting', text: 'checking…' };
  if (status === null) return { kind: 'reads', text: '✓ reads' };
  return { kind: 'wrong', text: '⚠ ' + status };
};
const phraseHtml = (phrase, i, p) => {
  const example = (phrase.examples || [])[0];
  return '<div class="phrase"><div class="top"><code>' + html(phrase.phrase) + '</code>'
    + '<span class="use">' + (phrase.use ? 'resource ' + html(phrase.use) : '') + '</span>'
    + '<button data-take="' + i + ':' + p + '">Use this</button></div>'
    + (phrase.line && phrase.line !== phrase.phrase ? '<div class="does">Writes: <code>' + html(phrase.line) + '</code></div>' : '')
    + (phrase.does ? '<div class="does">' + html(phrase.does) + '</div>' : '')
    + (example ? '<div class="example">e.g. <code>' + html(example.line) + '</code>' + (example.gives ? ' → ' + html(example.gives) : '') + '</div>' : '')
    + '</div>';
};
const render = () => {
  const steps = state.steps;
  const typing = document.activeElement && document.activeElement.dataset ? document.activeElement : null;
  const at = typing && typing.dataset.text !== undefined
    ? { i: typing.dataset.text, start: typing.selectionStart, end: typing.selectionEnd, direction: typing.selectionDirection, scroll: typing.scrollTop } : null;
  const open = [...$('steps').querySelectorAll('details')].map(d => d.open);
  $('steps').innerHTML = steps.map((step, i) => {
    const status = statusOf(step, i);
    const rows = Math.max(1, step.text.split('\\n').length);
    return '<div class="step ' + status.kind + '" style="margin-left:' + (1.6 * step.depth) + 'em">'
      + '<div class="head"><input type="checkbox" data-use="' + i + '"' + (step.use ? ' checked' : '') + ' title="Write this step">'
      + '<span class="words">' + html(step.step) + '</span><span class="status ' + status.kind + '">' + html(status.text) + '</span></div>'
      + '<textarea class="code" data-text="' + i + '" rows="' + rows + '" spellcheck="false" placeholder="Write the line here, or use a phrase below">' + html(step.text) + '</textarea>'
      + (step.whole && step.text === step.skeleton ? '<details><summary>' + 'The body Copilot wrote (checked, its example run)</summary><pre>' + html(step.whole) + '</pre><button data-whole="' + i + '">Take this body</button></details>' : '')
      + (step.guess ? '<div class="note">Says only part of it: <code>' + html(step.guess) + '</code></div>' : '')
      + (step.left.length && step.text === '' ? '<div class="note">No phrase says: ' + step.left.map(w => '<code>' + html(w) + '</code>').join(' ') + '</div>' : '')
      + (step.phrases.length ? '<details' + (step.found ? '' : ' open') + '><summary>' + (step.found ? 'Other phrases' : 'Phrases like it') + ' (' + step.phrases.length + ')</summary>'
        + step.phrases.map((phrase, p) => phraseHtml(phrase, i, p)).join('') + '</details>' : '')
      + '</div>';
  }).join('');
  const shown = $('steps').querySelectorAll('details');
  if (shown.length === open.length) shown.forEach((d, n) => { d.open = open[n]; });
  const box = at && $('steps').querySelector('textarea[data-text="' + at.i + '"]');
  if (box) {
    box.focus();
    box.setSelectionRange(at.start, at.end, at.direction);
    box.scrollTop = at.scroll;
  }
  const used = steps.filter(s => s.use), empty = used.filter(s => !s.text.trim()).length;
  const wrong = steps.filter((s, i) => s.use && s.text.trim() && state.statuses[i]).length;
  $('summary').textContent = !steps.length ? '' : used.length + ' of ' + steps.length + ' steps'
    + (wrong ? ', ' + wrong + ' not read' : '') + (empty ? ', ' + empty + ' with no line' : '') + (state.note ? ' · ' + state.note : '');
  $('insert').disabled = !used.length;
  save();
};
let timer;
const check = () => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    state.statuses = [];
    render();
    vscode.postMessage({ check: state.steps, comments: $('comments').checked });
  }, 600);
};
const suggest = () => {
  state.plan = $('plan').value;
  if (!state.plan.trim()) return;
  $('suggest').disabled = true;
  $('busy').textContent = 'writing the lines…';
  $('error').textContent = '';
  save();
  vscode.postMessage({ suggest: state.plan });
};
$('suggest').addEventListener('click', suggest);
$('plan').addEventListener('keydown', event => { if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); suggest(); } });
$('plan').addEventListener('input', () => { state.plan = $('plan').value; save(); });
$('steps').addEventListener('input', event => {
  const i = event.target.dataset.text;
  if (i === undefined) return;
  state.steps[i].text = event.target.value;
  event.target.rows = Math.max(1, event.target.value.split('\\n').length);
  delete state.statuses[i];
  save();
  check();
});
$('steps').addEventListener('change', event => {
  const i = event.target.dataset.use;
  if (i === undefined) return;
  state.steps[i].use = event.target.checked;
  render();
  check();
});
$('steps').addEventListener('click', event => {
  const whole = event.target.dataset.whole;
  if (whole !== undefined) {
    state.steps[whole].text = state.steps[whole].whole;
    render();
    return check();
  }
  const take = event.target.dataset.take;
  if (!take) return;
  const [i, p] = take.split(':').map(Number);
  vscode.postMessage({ take: { step: state.steps[i], phrase: state.steps[i].phrases[p] }, at: i });
});
$('comments').addEventListener('change', () => { render(); check(); });
$('insert').addEventListener('click', () => vscode.postMessage({ insert: state.steps, comments: $('comments').checked }));
window.addEventListener('message', event => {
  const message = event.data;
  if (message.steps) {
    state.steps = message.steps, state.statuses = [], state.note = message.note || '';
    $('suggest').disabled = false, $('busy').textContent = '';
    render();
    if (state.steps.length) vscode.postMessage({ check: state.steps, comments: $('comments').checked });
  } else if (message.taken) {
    state.steps[message.at] = message.taken;
    render();
    check();
  } else if (message.statuses) {
    state.statuses = message.statuses, state.note = message.note || '';
    render();
  } else if (message.error) {
    $('suggest').disabled = false, $('busy').textContent = '';
    $('error').textContent = message.error;
  }
});
render();
if (state.plan && !state.steps.length && ${json(!!plan)}) suggest();
</script></body></html>`;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

module.exports = { planPage };
