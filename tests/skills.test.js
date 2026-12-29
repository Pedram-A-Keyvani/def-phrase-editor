// The skills for an AI agent: node --test tests/skills.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const lib = require('../lib');

const HERE = path.join(__dirname, '..');

test('each skill is named as its folder, says when it is used, and goes in the package', () => {
  const skills = lib.skillsIn(HERE);
  assert.deepEqual(skills.map(skill => skill.name), ['fix-problems', 'new-word', 'write-def-phrase']);
  const build = fs.readFileSync(path.join(HERE, 'build_vsix.py'), 'utf8');
  for (const { name, text } of skills) {
    const head = /^---\n([\s\S]*?)\n---\n/.exec(text);
    assert.ok(head, `${name} starts with its frontmatter`);
    assert.match(head[1], new RegExp(`^name: ${name}$`, 'm'));
    const description = /^description: (.+)$/m.exec(head[1]);
    assert.ok(description && description[1].length > 40 && description[1].length <= 1024, `${name} has a description`);
    assert.match(description[1], /Use it when/);
    assert.ok(build.includes(`"skills/${name}/SKILL.md"`), `${name} is in build_vsix.py`);
    assert.doesNotMatch(text, /`use |^use /m, 'what a file uses is under resources');
  }
});

test('the skills are written for Copilot and Claude Code, and again only when they changed', () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'skills-'));
  try {
    const skills = [{ name: 'a', text: '---\nname: a\n---\none\n' }, { name: 'b', text: '---\nname: b\n---\ntwo\n' }];
    assert.deepEqual(lib.addSkills(skills, workspace),
      ['.github/skills/a/SKILL.md', '.github/skills/b/SKILL.md', '.claude/skills/a/SKILL.md', '.claude/skills/b/SKILL.md']);
    assert.equal(fs.readFileSync(path.join(workspace, '.claude/skills/b/SKILL.md'), 'utf8'), skills[1].text);
    assert.deepEqual(lib.addSkills(skills, workspace), []);
    fs.writeFileSync(path.join(workspace, '.github/skills/a/SKILL.md'), 'old');
    assert.deepEqual(lib.addSkills(skills, workspace), ['.github/skills/a/SKILL.md']);
    assert.equal(fs.readFileSync(path.join(workspace, '.github/skills/a/SKILL.md'), 'utf8'), skills[0].text);
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
});

test('the skills in the folders beside this one are these', () => {
  const ours = lib.skillsIn(path.join(__dirname, '..'));
  for (const folder of require('./beside').written) for (const place of ['.claude', '.github']) for (const skill of ours) {
    const copy = path.join(folder, place, 'skills', skill.name, 'SKILL.md');
    if (fs.existsSync(copy)) assert.equal(fs.readFileSync(copy, 'utf8'), fs.readFileSync(path.join(__dirname, '..', 'skills', skill.name, 'SKILL.md'), 'utf8'), copy);
  }
});
