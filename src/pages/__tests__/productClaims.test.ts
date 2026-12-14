// Diretiva Mestre (camada 01, "nenhuma funcionalidade anunciada como completa quando a capacidade real é parcial"):
// varre o texto das telas atrás de promessas já identificadas como falsas. Comentários de código são ignorados.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOTS = ['src/pages', 'src/components', 'src/features'];
// [expressão, por que é falsa]
const FORBIDDEN: [RegExp, string][] = [
  [/tablatura perfeita/i, 'a conversão de áudio é estimativa, não transcrição perfeita'],
  [/Intelig[êe]ncia de Duas Guitarras/i, 'o mapa Lead/Rhythm saiu da interface (D007); nenhuma tela o oferece'],
  [/respira[çc][ãa]o para sax/i, 'sax não é suportado'],
  [/calibra[çc][ãa]o de lat[êe]ncia/i, 'não existe calibração de latência'],
  [/precis[ãa]o milim[ée]trica/i, 'sem medição que sustente'],
  [/DEMO CALIBRADA/, 'a demo é sintetizada, não calibrada'],
  [/Valida[çc][ãa]o F[íi]sica ✓|100% v[áa]lida e ergonomicamente/i, 'não houve validação física (R-005 pendente)'],
  [/Grava[çc][ãa]o Aut[êe]ntica \(/, 'o selo deve seguir a origem real do som'],
  [/or[áa]culos independentes/i, 'não há oráculos independentes'],
  [/Ficha T[ée]cnica Forense|Stem Isolado Real|Gate 0 Homologado/i, 'o demonstrador de timbres é áudio sintetizado'],
  [/grava[çc][ãa]o original sincronizada|Fidelidade Real/i, 'o Play toca o áudio enviado ou síntese; o demonstrador é sintetizado'],
  [/Canon Rock|JerryC/, 'as demos são arpejo/padrão sintético, não a obra citada'],
  [/ISRC-BR-BMG-1964|CC-MUSOPEN-2005|Gravação Canônica/, 'metadado fonográfico inventado (V-01)'],
  [/Garota de Ipanema|USPR36400010/, 'o áudio sintetizado não é a obra nem o fonograma citados'],
  // Diretiva 008 (HD-07 e catálogo)
  [/Biblioteca ilimitada/i, 'o plano mais alto tem teto de 5.000 músicas (PLAN_CATALOG), aplicado no servidor'],
  [/Cat[áa]logo Auditado|Cat[áa]logo Soberano Verificado|Direitos Verificados/i, 'a classificação de direitos é regra automática sobre a licença declarada, não auditoria'],
  [/Processar [ÁA]udio(?! no Conversor)/, 'o catálogo não distribui áudio; o botão levava ao Converter sem a obra'],
  [/Tab de Refer[êe]ncia/, 'o catálogo não oferece tablatura de referência'],
];

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return d.name === '__tests__' ? [] : files(p);
    return /\.tsx$/.test(d.name) ? [p] : [];
  });
}
const stripComments = (s: string) => s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('Promessas da interface correspondem ao que o produto faz', () => {
  const every = ROOTS.flatMap((r) => files(path.resolve(process.cwd(), r)));
  const tsFiles = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? (d.name === '__tests__' ? [] : tsFiles(p)) : /\.tsx?$/.test(d.name) ? [p] : [];
  });
  const sources = tsFiles(path.resolve(process.cwd(), 'src')).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  // Só componentes efetivamente importados por algum arquivo (código morto não chega ao usuário)
  const all = every.filter((f) => new RegExp(`['"/]${path.basename(f, '.tsx')}['"]`).test(sources));
  it('registra o código morto encontrado (componentes que nenhum arquivo importa)', () => {
    const dead = every.filter((f) => !all.includes(f)).map((f) => path.relative(process.cwd(), f).replace(/\\/g, '/'));
    expect(dead.sort()).toEqual(['src/components/ArrangementMapViewer.tsx', 'src/components/MultiInstrumentAdapter.tsx']);
  });
  for (const [re, why] of FORBIDDEN) {
    it(`não anuncia ${re.source} (${why})`, () => {
      const hits = all.filter((f) => re.test(stripComments(fs.readFileSync(f, 'utf8')))).map((f) => path.relative(process.cwd(), f));
      expect(hits).toEqual([]);
    });
  }
});
