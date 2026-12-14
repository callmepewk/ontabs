// Diretiva 006 §5 — spike de viabilidade (NÃO é suporte ao formato): o alphaTab (MPL-2.0, já dependência
// do projeto) consegue escrever e ler Guitar Pro 7 em Node? Caminho: Tab OnTabs → alphaTex → Score → .gp → Score.
import * as alphaTab from '@coderline/alphatab';
import { tabToAlphaTex } from '../../src/engine/notation/alphaTexAdapter';
const at: any = alphaTab;
const settings = new at.Settings();
const tab: any = { id: 's', title: 'Spike GP7', artist: 'OnTabs', instrument: 'guitar', tuning: ['D2','A2','D3','G3','B3','E4'], bpm: 90, durationSeconds: 4, difficulty: 'easy', sections: [], createdAt: '', updatedAt: '', source: 'manual',
  notes: [ { timestamp: 0, stringNumber: 6, fret: 0, duration: 0.333 }, { timestamp: 0.333, stringNumber: 6, fret: 3, duration: 0.333 }, { timestamp: 0.667, stringNumber: 5, fret: 0, duration: 0.667 } ] };
const imp = new at.importer.AlphaTexImporter();
imp.initFromString(tabToAlphaTex(tab), settings);
const score = imp.readScore();
console.log('exporters disponíveis:', Object.keys(at.exporter || {}).join(', '));
const gp: Uint8Array = new at.exporter.Gp7Exporter().export(score, settings);
console.log('GP7 gerado:', gp.length, 'bytes; assinatura', Buffer.from(gp.slice(0, 2)).toString('latin1'), '(zip)');
const back = at.importer.ScoreLoader.loadScoreFromBytes(gp, settings);
const tr = back.tracks[0];
console.log('relido: título', JSON.stringify(back.title), '| tempo', back.tempo, '| afinação MIDI (aguda→grave)', JSON.stringify(tr.staves[0].stringTuning.tunings));
const beats = tr.staves[0].bars.flatMap((b: any) => b.voices[0].beats).filter((b: any) => b.notes.length);
console.log('notas (corda alphaTab 1=grave / casa : duração):', beats.map((b: any) => b.notes.map((n: any) => `${n.string}/${n.fret}`).join('+') + ':' + b.duration).join('  '));
