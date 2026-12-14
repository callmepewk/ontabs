// scripts/audit/orphanAudioReport.mts — SOMENTE LEITURA. Lista arquivos em uploads/audio cuja música não existe mais
// em data/ontabs-store.json (sobras de exclusões feitas antes da correção V-03). Não apaga nada: a decisão é sua.
// Uso: npx tsx scripts/audit/orphanAudioReport.mts
import fs from 'node:fs';
import path from 'node:path';
const audioDir = path.resolve('uploads', 'audio');
const store = JSON.parse(fs.readFileSync(path.resolve('data', 'ontabs-store.json'), 'utf8'));
const songs = new Set<string>((store.songs ?? []).map((s: { id: string }) => s.id));
const files = fs.existsSync(audioDir) ? fs.readdirSync(audioDir) : [];
const orphans = files.filter((f) => f.startsWith('song_') && !songs.has(f.replace(/\.[a-z0-9]+$/i, '')));
const bytes = orphans.reduce((a, f) => a + fs.statSync(path.join(audioDir, f)).size, 0);
console.log(JSON.stringify({ audioFiles: files.length, orphans: orphans.length, orphanMB: Math.round(bytes / 1048576 * 10) / 10, list: orphans }, null, 2));
