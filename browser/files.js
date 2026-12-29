// What lib.js asks of Node, of files that are in memory: path -> text
'use strict';
const files = exports.files = new Map();
const path = exports.path = {
  sep: '/', delimiter: ':',
  normalize: file => {
    const out = [];
    for (const part of file.split('/')) if (part === '..') out.pop(); else if (part && part !== '.') out.push(part);
    return '/' + out.join('/');
  },
  join: (...parts) => path.normalize(parts.join('/')),
  resolve: (...parts) => path.normalize(parts.reduce((all, part) => part.startsWith('/') ? part : all + '/' + part, '')),
  dirname: file => file.slice(0, file.lastIndexOf('/')) || '/',
  basename: (file, end = '') => { const name = file.slice(file.lastIndexOf('/') + 1); return end && name.endsWith(end) ? name.slice(0, -end.length) : name; },
  extname: file => /[^/](\.[^./]*)$/.exec(file)?.[1] || '',
  relative: (from, to) => {
    const a = from.split('/').filter(Boolean), b = to.split('/').filter(Boolean);
    while (a.length && a[0] === b[0]) a.shift(), b.shift();
    return [...a.map(() => '..'), ...b].join('/');
  },
};
const inside = folder => {
  const top = folder === '/' ? '/' : folder + '/', found = new Map(); // name -> whether it is a folder
  for (const file of files.keys()) if (file.startsWith(top)) { const [name, ...more] = file.slice(top.length).split('/'); found.set(name, more.length > 0); }
  return found;
};
const none = file => { throw new Error(`no file ${file}`); };
exports.fs = {
  existsSync: file => files.has(file) || inside(file).size > 0,
  readFileSync: file => files.get(file) ?? none(file),
  realpathSync: file => file,
  statSync: file => files.has(file) ? { isFile: () => true, isDirectory: () => false, mtimeMs: 0 } : inside(file).size ? { isFile: () => false, isDirectory: () => true, mtimeMs: 0 } : none(file),
  readdirSync: (folder, options) => {
    const found = [...inside(folder)];
    if (!found.length) none(folder);
    return found.map(([name, isFolder]) => options?.withFileTypes ? { name, isDirectory: () => isFolder, isFile: () => !isFolder } : name);
  },
};
