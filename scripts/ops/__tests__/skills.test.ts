// As skills do projeto (skills/) precisam apontar para comandos e arquivos que EXISTEM (Diretiva final §6).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { WORKFLOWS } from '../ontabs-ops.mts';

// Versionadas em skills/ (a ponte não grava em .claude/). Para o Claude Code carregar: copiar para .claude\skills\.
const DIR = path.resolve(process.cwd(), 'skills');
const skills = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((d) => fs.existsSync(path.join(DIR, d, 'SKILL.md'))) : [];

describe('Skills do OnTabs', () => {
  it('existem e não são vazias', () => {
    expect(skills.length).toBeGreaterThanOrEqual(7);
    for (const s of skills) expect(fs.readFileSync(path.join(DIR, s, 'SKILL.md'), 'utf8').length).toBeGreaterThan(600);
  });
  for (const s of skills) {
    it(`${s}: frontmatter válido e referências reais`, () => {
      const md = fs.readFileSync(path.join(DIR, s, 'SKILL.md'), 'utf8');
      expect(md).toMatch(new RegExp(`^---\\nname: ${s}\\ndescription: .{20,}\\n---`));
      for (const m of md.matchAll(/ontabs-ops\.mts (\w[\w-]*)/g)) expect(WORKFLOWS.map((w) => w.name)).toContain(m[1]);
      for (const m of md.matchAll(/`((?:scripts|src)\/[\w./-]+\.(?:ts|mts|ps1|txt))`/g)) expect(fs.existsSync(path.resolve(process.cwd(), m[1])), m[1]).toBe(true);
    });
  }
});
