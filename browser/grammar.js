// Reads lines with a TextMate grammar, as VS Code does, in the browser's own regular expressions: what syntaxes/def.tmLanguage.json
// uses of one (match, begin with end or while, captures, contentName). A body in a language that is not here has its texts,
// comments and numbers colored.
'use strict';
const OTHER = [
  { name: 'string.other', match: '"(?:[^"\\\\]|\\\\.)*"' },
  { name: 'comment.other', begin: '/\\*', end: '\\*/', patterns: [] },
  { name: 'constant.numeric.other', match: '(?<![\\w#.])\\d+(?:\\.\\d+)?' },
];
const made = new Map();
const pattern = source => made.get(source) || made.set(source, new RegExp(source, 'dgu')).get(source);
const at = (source, line, from) => { const one = pattern(source); one.lastIndex = from; return one.exec(line); };
const filled = (source, m) => source.replace(/\\(\d)/g, (_, n) => (m[n] || '').replace(/[.*+?^${}()|[\]\\/-]/g, c => c === '-' ? '\\x2d' : '\\' + c));

exports.reader = grammar => {
  const flat = new Map(); // patterns -> the same, without `include`
  const rulesOf = (patterns, seen = new Set()) => {
    if (flat.has(patterns)) return flat.get(patterns);
    const rules = patterns.flatMap(rule => {
      if (!rule.include) return rule.match || rule.begin ? [rule] : rulesOf(rule.patterns || [], seen);
      if (rule.include[0] !== '#') return OTHER;
      if (seen.has(rule.include)) return [];
      const named = grammar.repository[rule.include.slice(1)];
      return rulesOf([named], new Set([...seen, rule.include]));
    });
    if (!seen.size) flat.set(patterns, rules);
    return rules;
  };

  // colors LINE from FROM under the rules of STACK, telling `paint(start, end, scope)`; gives the rules open at its end
  function read(line, from, stack, paint) {
    const captured = (captures, m) => {
      for (const [n, capture] of Object.entries(captures || {})) {
        const span = m.indices[n];
        if (!span || span[0] === span[1]) continue;
        if (capture.name) paint(span[0], span[1], capture.name);
        if (capture.patterns) read(line.slice(0, span[1]), span[0], [{ rules: rulesOf(capture.patterns) }], paint);
      }
    };
    for (let position = from, turns = 0; turns < 2 * line.length + 50; turns++) {
      const top = stack.at(-1);
      let best = top.end && at(top.end, line, position), rule = null;
      for (const one of top.rules) {
        const m = at(one.match || one.begin, line, position);
        if (m && (!best || m.index < best.index)) best = m, rule = one;
      }
      const start = best ? best.index : line.length;
      if (top.inside) paint(position, start, top.inside);
      if (!best) break;
      const end = start + best[0].length;
      if (!rule) { // the end of the one that is open
        if (top.rule.name) paint(start, end, top.rule.name);
        captured(top.rule.endCaptures || top.rule.captures, best);
        stack = stack.slice(0, -1);
      } else if (rule.match) {
        if (rule.name) paint(start, end, rule.name);
        captured(rule.captures, best);
        if (end === position) { if (end >= line.length) break; position++; continue; }
      } else {
        if (rule.name) paint(start, end, rule.name);
        captured(rule.beginCaptures || rule.captures, best);
        stack = [...stack, { rule, rules: rulesOf(rule.patterns || []), inside: rule.contentName || rule.name, end: rule.end && filled(rule.end, best), while: rule.while && filled(rule.while, best) }];
      }
      position = end;
    }
    return stack;
  }

  // each line's scopes: for each letter, the last one said of it
  return lines => {
    let stack = [{ rules: rulesOf(grammar.patterns) }];
    return lines.map(line => {
      const scopes = Array(line.length).fill('');
      const ended = stack.findIndex(one => one.while && !at(one.while, line, 0));
      if (ended > 0) stack = stack.slice(0, ended);
      stack = read(line, 0, stack, (start, end, scope) => { if (!scope.startsWith('meta.')) scopes.fill(scope, start, end); });
      return scopes;
    });
  };
};
