// src/pages/PlayPage.tsx
// OnTabs Play — Experiência Rítmica Soberana com Suporte Completo à Biblioteca:
// MPB Brasileiro, Rock Internacional (Rolling Stones), Cozy Neo-Soul (Common Saints) e Demos.
// Highway rítmica com síntese de áudio Web Audio adaptada, feedback visual de acerto e suporte a teclado/gamepad.

import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { PlayScreen } from '@/features/play/PlayScreen';
import { generateGameChart } from '@/features/play/chartGenerator';
import { UniversalMusicEngine } from '@/engine/universalMusicEngine';
import { GameChart, TabEvent } from '@/features/play/types';
import { musicService, PaginatedSongs } from '@/services/musicService';
import { tabService } from '@/services/tabService';
import { Song, Tab, TabNoteEvent } from '@/types/domain';
import { Button, Card } from '@/components/ui';

function toPlayDifficulty(d?: string): 'easy' | 'medium' | 'hard' | 'expert' {
  if (d === 'beginner' || d === 'easy') return 'easy';
  if (d === 'intermediate' || d === 'medium') return 'medium';
  if (d === 'advanced' || d === 'hard') return 'hard';
  if (d === 'expert') return 'expert';
  return 'medium';
}

function calculateMidiPitch(stringNumber: number, fret = 0, isBass = false, isBass5 = false): number {
  if (isBass5) {
    const bass5Bases = [43, 38, 33, 28, 23]; // Cordas 1 a 5 (G2, D2, A1, E1, B0)
    const base = bass5Bases[stringNumber - 1] ?? 28;
    return base + fret;
  }
  if (isBass) {
    const bassBases = [43, 38, 33, 28]; // Cordas 1 a 4 (G2, D2, A1, E1)
    const base = bassBases[stringNumber - 1] ?? 28;
    return base + fret;
  }
  const guitarBases = [64, 59, 55, 50, 45, 40]; // Cordas 1 a 6 (E4, B3, G3, D3, A2, E2)
  const base = guitarBases[stringNumber - 1] ?? 50;
  return base + fret;
}

function tabNotesToTabEvents(notes: TabNoteEvent[], isBass = false, isBass5 = false): TabEvent[] {
  const map = new Map<number, { strings: number[]; maxDuration: number; midiPitches: number[] }>();
  for (const n of notes) {
    const key = Math.round((n.timestamp || 0) * 100) / 100;
    const stringList: number[] = Array.isArray(n.strings)
      ? n.strings
      : [n.stringNumber !== undefined ? n.stringNumber : 1];
    const dur: number = n.sustainMs
      ? n.sustainMs / 1000
      : (n.duration !== undefined ? n.duration : 0);

    const fret = n.fret ?? 0;
    const pitches = stringList.map((strNum) => calculateMidiPitch(strNum, fret, isBass, isBass5));

    const existing = map.get(key);
    if (existing) {
      for (let sIdx = 0; sIdx < stringList.length; sIdx++) {
        const s = stringList[sIdx];
        if (!existing.strings.includes(s)) {
          existing.strings.push(s);
          existing.midiPitches.push(pitches[sIdx]);
        }
      }
      if (dur > existing.maxDuration) existing.maxDuration = dur;
    } else {
      map.set(key, {
        strings: [...stringList],
        maxDuration: dur,
        midiPitches: [...pitches],
      });
    }
  }

  const events: TabEvent[] = [];
  for (const [timestamp, data] of map.entries()) {
    events.push({
      timestamp,
      strings: data.strings,
      sustainMs: data.maxDuration > 0 ? Math.round(data.maxDuration * 1000) : undefined,
      midiPitch: data.midiPitches[0],
      midiPitches: data.midiPitches,
    });
  }

  return events.sort((a, b) => a.timestamp - b.timestamp);
}

// Padrão rítmico sintético de demonstração (só pistas, sem altura musical: não é nenhuma obra)
const CANON_DEMO_TAB_EVENTS: TabEvent[] = [
  { timestamp: 1.0, strings: [1] },
  { timestamp: 1.5, strings: [2] },
  { timestamp: 2.0, strings: [3] },
  { timestamp: 2.5, strings: [2] },
  { timestamp: 3.0, strings: [1] },
  { timestamp: 3.5, strings: [4] },
  { timestamp: 4.0, strings: [1, 2] },
  { timestamp: 4.5, strings: [3] },
  { timestamp: 5.0, strings: [2] },
  { timestamp: 5.5, strings: [1] },
  { timestamp: 6.0, strings: [3] },
  { timestamp: 6.5, strings: [2] },
  { timestamp: 7.0, strings: [1, 3] },
  { timestamp: 7.5, strings: [2] },
  { timestamp: 8.0, strings: [1] },
  { timestamp: 8.5, strings: [4] },
  { timestamp: 9.0, strings: [2] },
  { timestamp: 9.5, strings: [3] },
  { timestamp: 10.0, strings: [1] },
  { timestamp: 10.5, strings: [2] },
  { timestamp: 11.0, strings: [3] },
  { timestamp: 11.5, strings: [2] },
  { timestamp: 12.0, strings: [1] },
  { timestamp: 12.5, strings: [4] },
  { timestamp: 13.0, strings: [1, 2] },
  { timestamp: 14.0, strings: [1, 3], sustainMs: 1500 },
];

export function PlayPage() {
  const { songId } = useParams();
  const navigate = useNavigate();
  const [song, setSong] = useState<Song | null>(null);
  const [chart, setChart] = useState<GameChart | null>(null);
  const [rawTab, setRawTab] = useState<Tab | null>(null);
  const [loading, setLoading] = useState(Boolean(songId));
  const [librarySongs, setLibrarySongs] = useState<Song[]>([]);
  const [emptyExtractionReason, setEmptyExtractionReason] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<'all' | 'mpb' | 'rock' | 'cozy' | 'demo'>('all');
  const [searchFilter, setSearchFilter] = useState('');

  useEffect(() => {
    // Carrega até 50 músicas da biblioteca para permitir seleção imediata de todo o catálogo
    musicService.listLibrary(1, 50).then((res: PaginatedSongs) => {
      setLibrarySongs(res.items);
    }).catch(() => null);
  }, []);

  useEffect(() => {
    if (!songId) {
      setLoading(false);
      setEmptyExtractionReason(null);
      return;
    }
    (async () => {
      try {
        const s = await musicService.getSong(songId);
        setSong(s);
        if (s?.tabId) {
          const tab = await tabService.get(s.tabId);
          if (tab) {
            setRawTab(tab);
            if (!tab.notes || tab.notes.length === 0) {
              setEmptyExtractionReason('A tablatura desta música não possui notas extraídas. Nenhuma chart de jogo pôde ser fabricada.');
              setLoading(false);
              return;
            }

            const universalEngine = UniversalMusicEngine.getInstance();
            const profile = universalEngine.extractSongProfile(s, tab);
            const tabEvents = tabNotesToTabEvents(tab.notes, profile.isBass, profile.isBass5);

            const canonicalLyrics: Array<{ time: number; text: string }> | undefined = undefined;
            // Letras sincronizadas de obras protegidas estavam embutidas aqui e iam no bundle público.
            // Movidas para data/quarantine/lyrics-hd-f1.json (fora do git), pendentes de licença (HD-F1).
            // Letra só deve vir de fonte licenciada pela API, nunca do código do front.

            const realChart = generateGameChart(tabEvents, {
              songId: tab.id,
              title: tab.title,
              artist: tab.artist,
              // V-01: metadados fonográficos só quando existem de verdade (antes: ISRC, ano e álbum inventados)
              album: s?.album,
              releaseYear: s?.releaseYear,
              bpm: profile.bpm,
              bpmSource: 'Andamento da tablatura',
              laneCount: 6,
              difficulty: toPlayDifficulty(tab.difficulty),
              durationSeconds: profile.durationSeconds,
              officialDurationSeconds: s?.durationSeconds || profile.durationSeconds || 180,
              officialUrl: s?.officialPlaybackUrl || s?.officialReferenceUrl,
              officialPlatform: s?.officialPlaybackUrl || s?.officialReferenceUrl ? 'Spotify' : undefined,
              isrc: s?.isrc,
              rhythmStyle: profile.rhythm.name,
              tuning: profile.tuning.join(' '),
              instrument: s?.instrument || tab.instrument || 'guitar',
              provenance: 'USER_EXTRACTED',
              lyrics: canonicalLyrics,
              lyricsProvenance: 'Letra de domínio público / estudo musical',
              chords: profile.chords.map(c => ({
                name: c.name,
                timestamp: c.timestamp,
                frequencies: c.frequencies,
                frets: c.frets,
              })),
              songKey: profile.songKey,
              sections: tab.sections?.map((sec) => ({
                id: sec.id,
                name: sec.name,
                startTime: sec.startTime,
                endTime: sec.endTime,
              })),
            });
            setChart(realChart);
          } else {
            setEmptyExtractionReason('Tablatura associada não foi encontrada no servidor.');
          }
        } else if (s) {
          setEmptyExtractionReason('Música ainda não possui tablatura processada associada.');
        } else {
          setEmptyExtractionReason('Música ou tablatura solicitada não foi encontrada no catálogo.');
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        setEmptyExtractionReason(msg || 'Erro ao carregar dados da faixa.');
      } finally {
        setLoading(false);
      }
    })();
  }, [songId]);

  const startDemoSong = (difficulty: 'easy' | 'medium' | 'hard' | 'expert' = 'medium') => {
    const demoChart = generateGameChart(CANON_DEMO_TAB_EVENTS, {
      songId: 'demo_canon_play',
      title: 'Treino de demonstração',
      artist: 'OnTabs (padrão rítmico sintético)',
      album: 'Demonstração do OnTabs (áudio sintetizado)',
      bpm: 130,
      bpmSource: 'Andamento Metronômico Medido',
      laneCount: 6,
      difficulty,
      durationSeconds: 16,
      officialDurationSeconds: 16,
      rhythmStyle: 'Rock Neoclássico 4/4',
      tuning: 'E Standard (E A D G B E)',
      provenance: 'SYNTHETIC_DEMO',
      lyrics: [
        { time: 1.0, text: 'Tema Principal em Ré Maior (Pachelbel Canon)' },
        { time: 8.0, text: 'Variação Rítmica Rock Alternada' },
      ],
      lyricsProvenance: 'Composição clássica em Domínio Público',
    });
    setSong({
      id: 'demo_canon_play',
      title: 'Treino de demonstração (sintético)',
      artist: 'OnTabs (padrão rítmico sintético)',
      durationSeconds: 16,
      audioUrl: 'synthetic',
      status: 'ready',
    });
    setChart(demoChart);
  };

  if (loading) {
    return (
      <div className="page" style={{ padding: '60px 16px', textAlign: 'center' }}>
        <p className="page-subtitle">Carregando faixa e gerando chart de execução...</p>
      </div>
    );
  }

  // Estado de recurso não encontrado
  if (emptyExtractionReason) {
    return (
      <div className="page" style={{ maxWidth: 640, margin: '60px auto', textAlign: 'center', padding: '0 16px' }}>
        <Card elevation={1} style={{ padding: 36 }}>
          <span style={{ fontSize: 40 }}>⚠️</span>
          <h2 style={{ fontSize: 20, margin: '16px 0 8px', color: 'var(--text-primary)' }}>Recurso Indisponível</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.6 }}>{emptyExtractionReason}</p>
          <div style={{ marginTop: 24, display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Button variant="secondary" onClick={() => navigate('/play')}>
              Ver Músicas do Jogo
            </Button>
            <Button variant="primary" onClick={() => navigate('/library')}>
              Ir para a Biblioteca
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // Se já temos a música e o chart prontos para jogar
  const effectiveAudioUrl = song?.audioUrl || 'synthetic';
  if (song && chart) {
    return (
      <PlayScreen
        chart={chart}
        audioUrl={effectiveAudioUrl}
        rawTab={rawTab}
        song={song}
        onExit={() => {
          setSong(null);
          setChart(null);
          setRawTab(null);
          navigate('/play');
        }}
      />
    );
  }

  // Filtragem dinâmica de músicas da biblioteca
  const filteredSongs = librarySongs.filter((s) => {
    const text = `${s.title} ${s.artist}`.toLowerCase();
    const matchesSearch = !searchFilter || text.includes(searchFilter.toLowerCase());

    if (!matchesSearch) return false;

    if (activeCategory === 'all') return true;
    if (activeCategory === 'mpb') {
      return (
        text.includes('jobim') ||
        text.includes('vinicius') ||
        text.includes('elis') ||
        text.includes('pixinguinha') ||
        text.includes('gilberto') ||
        text.includes('jorge ben') ||
        text.includes('chico') ||
        text.includes('buarque') ||
        text.includes('belchior') ||
        text.includes('caetano') ||
        text.includes('sampa') ||
        text.includes('construção') ||
        text.includes('construcao') ||
        text.includes('como nossos pais') ||
        text.includes('ipanema') ||
        text.includes('águas') ||
        text.includes('aguas') ||
        text.includes('carinhoso') ||
        text.includes('saudade') ||
        text.includes('nada')
      );
    }
    if (activeCategory === 'rock') {
      return (
        text.includes('rolling stones') ||
        text.includes('satisfaction') ||
        text.includes('paint it black') ||
        text.includes('angie') ||
        text.includes('sympathy') ||
        text.includes('wild horses') ||
        text.includes('pink floyd') ||
        text.includes('wish you were here') ||
        text.includes('beatles') ||
        text.includes('blackbird')
      );
    }
    if (activeCategory === 'cozy') {
      return (
        text.includes('common saints') ||
        text.includes('summer sun') ||
        text.includes('idris') ||
        text.includes('secret song') ||
        text.includes('khruangbin') ||
        text.includes('texas sun') ||
        text.includes('men i trust') ||
        text.includes('show me how')
      );
    }
    if (activeCategory === 'demo') {
      return text.includes('canon') || text.includes('jerryc');
    }
    return true;
  });

  // Tela principal do OnTabs Play
  return (
    <div className="page" style={{ maxWidth: 1040, margin: '0 auto', padding: '32px 16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 36 }}>🎸</span>
          <div>
            <h1 className="page-title" style={{ margin: 0 }}>OnTabs Play — Highway Rítmica</h1>
            <p className="page-subtitle" style={{ margin: 0 }}>
              Jogue na pista 5 lanes com áudio harmônico sincronizado, feedback visual de impacto e controles de teclado e gamepad.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <Button variant="secondary" onClick={() => navigate('/library')}>
            📚 Ver Todas na Biblioteca
          </Button>
        </div>
      </div>

      {/* Barra de Filtro de Categorias e Busca */}
      <div style={{ background: 'var(--surface-color, #1a1a1f)', border: '1px solid var(--border-color, #333)', borderRadius: 12, padding: 16, marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {[
              { id: 'all', label: `Todas as Músicas (${librarySongs.length})` },
              { id: 'mpb', label: '🇧🇷 MPB Brasileiro' },
              { id: 'rock', label: '🎸 Rock (Stones, Floyd, Beatles)' },
              { id: 'cozy', label: '✨ Cozy Neo-Soul (Common Saints, Khruangbin)' },
              { id: 'demo', label: '⚙️ Demonstrações' },
            ].map((cat) => {
              const active = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  onClick={() => setActiveCategory(cat.id as any)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 8,
                    fontSize: 13,
                    cursor: 'pointer',
                    border: active ? '1px solid #3ddc97' : '1px solid #3f3f46',
                    background: active ? 'rgba(61, 220, 151, 0.2)' : '#27272a',
                    color: active ? '#3ddc97' : '#d4d4d8',
                    fontWeight: active ? 700 : 500,
                  }}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <div style={{ minWidth: 220 }}>
            <input
              type="text"
              placeholder="🔍 Buscar por título ou artista..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: 6,
                background: '#121216',
                border: '1px solid #3f3f46',
                color: '#fff',
                fontSize: 13,
              }}
            />
          </div>
        </div>

        {/* Guia Rápido de Teclado */}
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: 12, fontSize: 12, color: '#a1a1aa', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, color: '#3ddc97' }}>⌨️ Controles do Teclado:</span>
          <span>Lanes 1 a 5: <kbd style={{ background: '#333', padding: '2px 6px', borderRadius: 4, color: '#fff' }}>A</kbd> <kbd style={{ background: '#333', padding: '2px 6px', borderRadius: 4, color: '#fff' }}>S</kbd> <kbd style={{ background: '#333', padding: '2px 6px', borderRadius: 4, color: '#fff' }}>D</kbd> <kbd style={{ background: '#333', padding: '2px 6px', borderRadius: 4, color: '#fff' }}>F</kbd> <kbd style={{ background: '#333', padding: '2px 6px', borderRadius: 4, color: '#fff' }}>G</kbd> ou <kbd style={{ background: '#333', padding: '2px 6px', borderRadius: 4, color: '#fff' }}>1</kbd> <kbd style={{ background: '#333', padding: '2px 6px', borderRadius: 4, color: '#fff' }}>2</kbd> <kbd style={{ background: '#333', padding: '2px 6px', borderRadius: 4, color: '#fff' }}>3</kbd> <kbd style={{ background: '#333', padding: '2px 6px', borderRadius: 4, color: '#fff' }}>4</kbd> <kbd style={{ background: '#333', padding: '2px 6px', borderRadius: 4, color: '#fff' }}>5</kbd></span>
          <span>• Gamepad USB Plug-and-Play suportado.</span>
        </div>
      </div>

      {/* Grade de Músicas Jogáveis */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 16 }}>
        {filteredSongs.map((s) => {
          const isMpb = s.artist.includes('Jobim') || s.artist.includes('Pixinguinha') || s.artist.includes('Gilberto') || s.artist.includes('Jorge Ben');
          const isStones = s.artist.includes('Rolling Stones');
          const isCommonSaints = s.artist.includes('Common Saints');

          const genreBadge = isMpb ? '🇧🇷 MPB / Bossa Nova' : isStones ? '🎸 Classic Rock' : isCommonSaints ? '✨ Cozy Neo-Soul' : '🎼 Clássico';
          const badgeColor = isMpb ? '#10b981' : isStones ? '#ef4444' : isCommonSaints ? '#c084fc' : '#ffd166';

          return (
            <div
              key={s.id}
              style={{
                background: 'var(--surface-color, #1a1a1f)',
                border: '1px solid var(--border-color, #333)',
                borderRadius: 12,
                padding: 18,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                transition: 'transform 0.15s ease, border-color 0.15s ease',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: badgeColor,
                      background: `rgba(255, 255, 255, 0.05)`,
                      padding: '3px 8px',
                      borderRadius: 4,
                      border: `1px solid ${badgeColor}`,
                    }}
                  >
                    {genreBadge}
                  </span>
                  <span style={{ fontSize: 12, color: '#a1a1aa' }}>
                    {s.bpm ? `${s.bpm} BPM` : '120 BPM'} · Tom: <strong style={{ color: '#10b981' }}>{s.songKey || s.key || '—'}</strong>
                  </span>
                </div>

                <h3 style={{ fontSize: 16, margin: '6px 0 2px', color: '#f4f4f5' }}>{s.title}</h3>
                <p style={{ fontSize: 13, color: '#a1a1aa', margin: '0 0 14px' }}>{s.artist}</p>
              </div>

              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button
                  className="btn btn-primary"
                  onClick={() => navigate(`/play/${s.id}`)}
                  style={{
                    flex: 1,
                    padding: '10px 14px',
                    fontSize: 13,
                    fontWeight: 700,
                    background: '#3ddc97',
                    color: '#000',
                    border: 'none',
                    borderRadius: 8,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  ▶ Jogar na Highway
                </button>

                {s.tabId && (
                  <Link
                    to={`/tab/${s.tabId}`}
                    style={{
                      padding: '10px 12px',
                      fontSize: 13,
                      background: '#27272a',
                      color: '#d4d4d8',
                      borderRadius: 8,
                      border: '1px solid #3f3f46',
                      display: 'flex',
                      alignItems: 'center',
                      textDecoration: 'none',
                    }}
                    title="Abrir reprodutor de tablatura e mixer"
                  >
                    🎼 Tab
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {filteredSongs.length === 0 && (
        <div style={{ padding: 40, background: 'rgba(255,255,255,0.02)', borderRadius: 12, textAlign: 'center', marginTop: 20 }}>
          <p style={{ color: '#888', fontSize: 14 }}>Nenhuma música encontrada para o filtro selecionado.</p>
          <button className="btn" onClick={() => { setActiveCategory('all'); setSearchFilter(''); }} style={{ marginTop: 8 }}>
            Limpar Filtros
          </button>
        </div>
      )}

      {/* Demos Sintéticas Calibradas */}
      <div style={{ marginTop: 32, padding: 20, background: 'rgba(255,255,255,0.02)', border: '1px dashed #ffd166', borderRadius: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
          <h2 style={{ fontSize: 16, margin: 0, color: '#ffd166', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>⚙️</span> Treino Rápido (demonstração)
          </h2>
          <span className="otp-pill" style={{ background: 'rgba(255, 209, 102, 0.15)', color: '#ffd166', border: '1px solid #ffd166', fontSize: 11 }}>
            [DEMO SINTETIZADA]
          </span>
        </div>
        <p style={{ fontSize: 12, color: '#aaa', margin: '0 0 12px 0' }}>
          Demonstração com áudio sintetizado para praticar o jogo. O atraso entre o som e as notas não é ajustável no OnTabs: se parecer atrasado, use fones com fio.
        </p>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            className="btn"
            style={{ padding: '8px 16px', fontWeight: 700, background: '#ffd166', color: '#000', fontSize: 12, borderRadius: 6, border: 'none', cursor: 'pointer' }}
            onClick={() => startDemoSong('medium')}
          >
            ▶ Iniciar Médio (130 BPM)
          </button>
          <button
            className="btn"
            style={{ padding: '8px 16px', background: 'rgba(255,255,255,0.08)', color: '#fff', fontSize: 12, borderRadius: 6, border: '1px solid #444', cursor: 'pointer' }}
            onClick={() => startDemoSong('expert')}
          >
            🔥 Iniciar Expert (Alta Densidade)
          </button>
        </div>
      </div>
    </div>
  );
}
