// Diretiva Mestre: o selo de origem do som no Play não pode chamar síntese de gravação.
import { describe, it, expect } from 'vitest';
import { describeAudioSourcePill } from '../audioEngine';

describe('Selo de origem do som no Play', () => {
  it('acompanhamento sintetizado nunca é apresentado como gravação', () => {
    const p = describeAudioSourcePill('SYNTHESIZED_ACCOMPANIMENT', 86, 198);
    expect(p.text).not.toMatch(/Gravação Autêntica|Gravação enviada|original\)/);
    expect(p.text).toMatch(/sintetizado/);
    expect(p.text).toMatch(/não é a gravação original/);
    expect(p.tone).toBe('synth');
  });

  it('gravação enviada pelo usuário é identificada como tal', () => {
    const p = describeAudioSourcePill('RECORDING', 86, 198);
    expect(p.text).toMatch(/Gravação enviada/);
    expect(p.tone).toBe('recording');
  });

  it('a contagem diz que são as notas do nível, não da tab inteira (antes: "86 notas na tab" com 198 na tab)', () => {
    expect(describeAudioSourcePill('RECORDING', 86, 198).text).toContain('86 notas neste nível, de 198 na tab');
    expect(describeAudioSourcePill('RECORDING', 198, 198).text).toContain('198 notas neste nível');
    expect(describeAudioSourcePill('SILENT_STUDY', 10, null).text).toMatch(/sem áudio/);
  });
});
