// Diretiva 011 — braço do instrumento: corda/casa reais, sincronia com o tempo e afinações de guitarra e baixo.
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Fretboard, midiName, tuningToMidi } from '../Fretboard';
import { laneKeys } from '@/features/play/gamepadManager';
import { safeNextPath } from '../RequireAuth';

const NOTES = [
  { timestamp: 0, stringNumber: 2, fret: 1, duration: 0.5 }, // C4
  { timestamp: 0.5, stringNumber: 3, fret: 0, duration: 0.5 }, // G3
  { timestamp: 1.0, stringNumber: 1, fret: 3, duration: 0.5 }, // G4
  { timestamp: 9.0, stringNumber: 6, fret: 15, duration: 0.5 }, // fora da janela, mas amplia o braço
];
const html = (t: number, props: Partial<Parameters<typeof Fretboard>[0]> = {}) =>
  renderToStaticMarkup(<Fretboard instrument="guitar" tuning={['E2', 'A2', 'D3', 'G3', 'B3', 'E4']} notes={NOTES} currentTime={t} {...props} />);

describe('Fretboard', () => {
  it('mostra como "soando agora" só a nota do instante, na corda e casa reais, com o nome correto', () => {
    const at = html(0.1);
    expect(at.match(/data-testid="fretboard-active-note"/g)).toHaveLength(1);
    expect(at).toContain('data-string="2" data-fret="1"');
    expect(at).toContain('C4 (corda 2, casa 1)');
    const later = html(1.1);
    expect(later).toContain('data-string="1" data-fret="3"');
    expect(later).toContain('G4 (corda 1, casa 3)');
  });

  it('as próximas notas (janela de 2 s) aparecem como contorno; as distantes não', () => {
    const at = html(0.1);
    expect(at.match(/data-testid="fretboard-upcoming-note"/g)).toHaveLength(2);
  });

  it('o braço tem uma casa clicável por corda e casa, e cresce até a casa mais alta usada', () => {
    const at = html(0);
    expect(at).toContain('data-testid="fret-cell-s6-f15"');
    expect(at).toContain('data-testid="fret-cell-s1-f0"');
    expect(at).toContain('data-strings="6"');
  });

  it('baixo de 4 cordas: 4 cordas com afinação E1 A1 D2 G2', () => {
    const bass = renderToStaticMarkup(<Fretboard instrument="bass" tuning={['E1', 'A1', 'D2', 'G2']} notes={[{ timestamp: 0, stringNumber: 4, fret: 3, duration: 1 }]} currentTime={0.2} />);
    expect(bass).toContain('data-strings="4"');
    expect(bass).toContain('G1 (corda 4, casa 3)');
    expect(bass).not.toContain('fret-cell-s5-');
  });

  it('afinação sem oitava (["E","A",...]) usa a padrão do instrumento em vez de quebrar', () => {
    expect(tuningToMidi('guitar', ['E', 'A', 'D', 'G', 'B', 'E'])).toEqual([40, 45, 50, 55, 59, 64]);
    expect(tuningToMidi('bass', ['E', 'A', 'D', 'G'])).toHaveLength(4);
    expect(midiName(60)).toBe('C4');
    expect(midiName(28)).toBe('E1');
  });
});

describe('Modo jogo: uma tecla por pista', () => {
  it('5 pistas usam as teclas configuradas; a 6ª ganha uma tecla livre (antes não tinha nenhuma)', () => {
    expect(laneKeys(['a', 's', 'd', 'f', 'g'], 5)).toEqual(['a', 's', 'd', 'f', 'g']);
    expect(laneKeys(['a', 's', 'd', 'f', 'g'], 6)).toEqual(['a', 's', 'd', 'f', 'g', 'h']);
    expect(laneKeys(['h', 'j', 'k', 'l', 'g'], 6)).toEqual(['h', 'j', 'k', 'l', 'g', ';']);
    expect(new Set(laneKeys(['q', 'w', 'e', 'r', 't'], 6)).size).toBe(6);
  });
});

describe('Login: destino depois de entrar', () => {
  it('só caminhos internos; nada de //host, URL absoluta ou barra invertida', () => {
    expect(safeNextPath('/tab/abc?x=1')).toBe('/tab/abc?x=1');
    expect(safeNextPath('//evil.example/x')).toBe('/library');
    expect(safeNextPath('https://evil.example')).toBe('/library');
    expect(safeNextPath('/\\evil.example')).toBe('/library');
    expect(safeNextPath(null)).toBe('/library');
  });
});
