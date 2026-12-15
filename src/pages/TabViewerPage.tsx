// src/pages/TabViewerPage.tsx
// Visualizador e Validador Interativo de Tablatura do Ontabs
// Com Inteligência de Arranjo Coletivo, Adaptação Multi-Instrumental, EQ de Estudo e Afinador

import { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Tab, Instrument, Song } from '@/types/domain';
import { tabService, ContentUnavailableError } from '@/services/tabService';
import { musicService } from '@/services/musicService';
import { validateTabNotes, TabValidationResult } from '@/engine/tabValidation';
// Diretiva 007: ArrangementMapViewer (seções e relações fixas, iguais para toda música) e
// MultiInstrumentAdapter (trocar instrumento/dificuldade só mudava rótulos; prometia transposição de
// baixo/sax e grade de bateria inexistentes) foram retirados da tela até existirem de verdade.
import { parseTuningToMidi, INSTRUMENT_CONFIGS } from '@/engine/tunings';
import { midiToScientific } from '@/engine/notes';
import { EqualizerControl } from '@/components/EqualizerControl';
import { ActiveListenerWidget } from '@/components/ActiveListenerWidget';
import { SynchronizedTabPlayer } from '@/components/SynchronizedTabPlayer';
import { Fretboard } from '@/components/Fretboard';
import { playInstrumentNote } from '@/engine/instrumentSynthesizer';
import { Button, Card } from '@/components/ui';

export function TabViewerPage() {
  const { id } = useParams<{ id: string }>();
  const [tab, setTab] = useState<Tab | null>(null);
  // Diretiva 011: posição da reprodução e tab em edição, para o braço do instrumento
  const [playheadSeconds, setPlayheadSeconds] = useState(0);
  const [liveTab, setLiveTab] = useState<Tab | null>(null);
  const fretCtxRef = useRef<AudioContext | null>(null);
  const [song, setSong] = useState<Song | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);
  const [validation, setValidation] = useState<TabValidationResult | null>(null);
  const [currentInstrument, setCurrentInstrument] = useState<Instrument>('guitar');
  const [currentDifficulty, setCurrentDifficulty] = useState<string>('intermediate');
  const [activeTabTool, setActiveTabTool] = useState<'tab' | 'eq' | 'tuner'>('tab');

  useEffect(() => {
    async function loadTab() {
      if (!id) return;
      try {
        const data = await tabService.get(id);
        if (data) {
          setTab(data);
          setCurrentInstrument(data.instrument || 'guitar');
          setCurrentDifficulty(data.difficulty || 'intermediate');

          if (data.songId) {
            musicService.getSong(data.songId).then((s) => setSong(s)).catch(() => null);
          }

          // Executa validação de integridade musical
          const val = validateTabNotes(
            (data.notes || []).map((n: any) => ({
              stringNumber: n.stringNumber || (n.strings ? n.strings[0] : 1),
              fret: n.fret !== undefined ? n.fret : 0,
              timestamp: n.timestamp || 0,
              duration: n.duration,
            })),
            data.instrument
          );
          setValidation(val);
        }
      } catch (err) {
        if (err instanceof ContentUnavailableError) setUnavailableReason(err.message);
        else console.error('Erro ao carregar tablatura:', err);
      } finally {
        setLoading(false);
      }
    }
    loadTab();
  }, [id]);

  if (loading) {
    return (
      <div className="page" style={{ maxWidth: 640, margin: '60px auto', textAlign: 'center', padding: '0 16px' }}>
        <p className="page-subtitle">Carregando tablatura...</p>
      </div>
    );
  }

  if (!tab && unavailableReason) {
    return (
      <div className="page" style={{ maxWidth: 640, margin: '60px auto', textAlign: 'center', padding: '0 16px' }}>
        <Card elevation={1} style={{ padding: 36 }}>
          <span style={{ fontSize: 40 }}>🔒</span>
          <h2 style={{ fontSize: 20, margin: '16px 0 8px', color: 'var(--text-primary)' }}>Tablatura indisponível</h2>
          <p data-testid="content-unavailable-reason" style={{ color: 'var(--text-secondary)', fontSize: 14, marginBottom: 24, lineHeight: 1.6 }}>
            {unavailableReason}
          </p>
          <Link to="/library">
            <Button variant="secondary">Voltar para a biblioteca</Button>
          </Link>
        </Card>
      </div>
    );
  }

  if (!tab) {
    return (
      <div className="page" style={{ maxWidth: 640, margin: '60px auto', textAlign: 'center', padding: '0 16px' }}>
        <Card elevation={1} style={{ padding: 36 }}>
          <span style={{ fontSize: 40 }}>⚠️</span>
          <h2 style={{ fontSize: 20, margin: '16px 0 8px', color: 'var(--text-primary)' }}>Tablatura não encontrada</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14, marginBottom: 24, lineHeight: 1.6 }}>
            O identificador solicitado não corresponde a nenhuma tablatura válida registrada no catálogo local.
          </p>
          <Link to="/library">
            <Button variant="secondary">Voltar para a biblioteca</Button>
          </Link>
        </Card>
      </div>
    );
  }

  // Diretiva 007: afinação REAL da tab (antes: sempre a padrão — uma tab em Drop D mostrava "e B G D A E")
  const instrumentConfig = INSTRUMENT_CONFIGS[tab.instrument || 'guitar'] || INSTRUMENT_CONFIGS['guitar']!;
  const tuningLabel = (() => {
    const t = Array.isArray(tab.tuning) && tab.tuning.length === instrumentConfig.stringsCount ? tab.tuning : instrumentConfig.defaultTuningNotes;
    try { return parseTuningToMidi(t).map((m) => midiToScientific(m)).join(' '); } catch { return instrumentConfig.defaultTuningNotes.join(' '); }
  })();

  return (
    <div className="page" style={{ maxWidth: 1040, margin: '0 auto', paddingBottom: 60 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <Link to="/library" style={{ color: 'var(--text-secondary)', fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            ← Voltar à Biblioteca
          </Link>
          <h1 className="page-title" style={{ marginTop: 4, marginBottom: 4 }}>{tab.title}</h1>
          <p className="page-subtitle" style={{ margin: 0 }}>
            {tab.artist} · Tom: <strong style={{ color: '#10b981' }}>{song?.songKey || song?.key || 'não identificado'}</strong> · Instrumento: <strong style={{ color: 'var(--accent-primary)' }}>{currentInstrument.toUpperCase()}</strong> · BPM: {tab.analysis && !tab.analysis.bpmEstimated ? `${tab.bpm} (padrão — não identificado no áudio)` : tab.bpm} · Afinação: <strong>{Array.isArray(tab.tuning) ? tab.tuning.join(' ') : 'E A D G B E'}</strong>
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <Link to={`/play/${tab.songId || tab.id}`}>
            <Button variant="primary">
              Tocar no OnTabs Play
            </Button>
          </Link>
        </div>
      </div>

      {/* D011 (Red Team F-02): a transcrição é de uma nota por vez; trechos de acorde viram cifras, não notas */}
      {tab.analysis && (
        <div data-testid="transcription-notice" role="note" style={{ marginBottom: 14, padding: '10px 14px', borderRadius: 8, border: '1px solid rgba(245, 158, 11, 0.45)', background: 'rgba(245, 158, 11, 0.08)', fontSize: 13, color: 'var(--text-secondary)' }}>
          <strong style={{ color: '#f59e0b' }}>Como esta tablatura foi gerada:</strong> a conversão transcreve <strong>uma nota por vez</strong> (melodias, riffs, arpejos, linhas de baixo).
          {tab.analysis.polyphonicSegments > 0
            ? <> Foram encontrados <strong>{tab.analysis.polyphonicSegments}</strong> trecho(s) com várias notas soando juntas (acordes batidos): eles <strong>não</strong> viraram notas na tablatura{tab.analysis.chordsFromAudio > 0 ? <>; viraram <strong>{tab.analysis.chordsFromAudio}</strong> cifra(s) lidas do áudio, na lista de acordes</> : <>; não foi possível ler um acorde claro neles</>}.</>
            : <> Nenhum trecho com várias notas ao mesmo tempo foi encontrado.</>}
          {' '}Revise e edite no modo editor.
        </div>
      )}

      {/* Seletor de Ferramenta / Aba */}
      <div role="tablist" aria-label="Ferramentas da tablatura" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20, borderBottom: '1px solid var(--border)', paddingBottom: 12 }}>
        {[
          { id: 'tab', label: '🎼 Tablatura', icon: '🎼' },
          { id: 'eq', label: '🎚️ Equalizador de Estudo (5 Faixas)', icon: '🎚️' },
          { id: 'tuner', label: '🎙️ Ouvinte Ativo & Afinador (Cents)', icon: '🎙️' },
        ].map((tool) => (
          <button
            key={tool.id}
            role="tab"
            aria-selected={activeTabTool === tool.id}
            onClick={() => setActiveTabTool(tool.id as any)}
            style={{
              flex: '0 1 auto',
              textAlign: 'left',
              padding: '8px 14px',
              borderRadius: 8,
              border: activeTabTool === tool.id ? '1px solid #10b981' : '1px solid var(--border)',
              background: activeTabTool === tool.id ? 'rgba(16, 185, 129, 0.2)' : 'var(--bg-elevated)',
              color: activeTabTool === tool.id ? '#10b981' : 'var(--text-muted)',
              fontWeight: activeTabTool === tool.id ? 700 : 400,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            {tool.label}
          </button>
        ))}
      </div>

      {/* Conteúdo Dinâmico por Ferramenta */}

      {activeTabTool === 'eq' && (
        <EqualizerControl />
      )}

      {activeTabTool === 'tuner' && (
        <ActiveListenerWidget activeTab={tab} />
      )}

      {/* Relatório de Validação Musical de Domínio */}
      {validation && (
        <div style={{
          background: validation.isValid ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
          border: `1px solid ${validation.isValid ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
          borderRadius: 8,
          padding: 12,
          marginBottom: 20,
          fontSize: 13,
        }}>
          {/* Diretiva 007: antes dizia "Validação Física ✓ 100% válida e ergonomicamente compatível" — não houve
              validação física (instrumento real). É uma verificação automática de regras da tablatura. */}
          <strong>Verificação automática da tablatura: </strong>
          {validation.isValid ? (
            <span style={{ color: '#10b981' }}>nenhum problema encontrado nas regras verificadas (cordas e casas existentes, uma nota por corda por vez, técnicas conhecidas).</span>
          ) : (
            <span style={{ color: '#ef4444' }}>{validation.errors.length} problema(s) encontrado(s) nas regras verificadas.</span>
          )}
          {validation.errors.length > 0 && (
            <ul style={{ marginTop: 6, marginBottom: 0, paddingLeft: 18 }}>
              {validation.errors.map((err, i) => (
                <li key={i}>{err.message}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Aba de Tablatura com Player Sincronizado Interativo */}
      {activeTabTool === 'tab' && (
        <>
          <SynchronizedTabPlayer
            initialTab={tab}
            onSave={async (updatedTab) => {
              await tabService.save(updatedTab);
              setTab(updatedTab);
            }}
            onTimeUpdate={setPlayheadSeconds}
            onTabChange={setLiveTab}
          />
          {/* Diretiva 011: o braço do instrumento acompanha a tablatura (corda e casa reais de cada nota) */}
          {INSTRUMENT_CONFIGS[tab.instrument] && (
            <Card style={{ marginTop: 16 }}>
              <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>Braço do instrumento</h3>
              <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--text-muted)' }}>
                As notas da tablatura aparecem na corda e casa onde são tocadas, no tempo da reprodução acima. Clique numa casa para ouvir e identificar a nota.
              </p>
              <Fretboard
                instrument={tab.instrument}
                tuning={(liveTab ?? tab).tuning}
                notes={(liveTab ?? tab).notes || []}
                currentTime={playheadSeconds}
                onPlayNote={(midi) => {
                  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
                  if (!Ctor) return;
                  fretCtxRef.current = fretCtxRef.current ?? new Ctor();
                  const ctx = fretCtxRef.current;
                  if (ctx.state === 'suspended') void ctx.resume();
                  playInstrumentNote(ctx, ctx.destination, tab.instrument === 'bass' ? 'bass' : 'guitar', midi, 1.0, 95);
                }}
              />
            </Card>
          )}
        </>
      )}

      <div style={{ marginTop: 24, display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: 13 }}>
        <div>Total de notas detectadas: {tab.notes?.length || 0}</div>
        <div>Afinação (grave → aguda): {tuningLabel}</div>
        <div>Dificuldade: {currentDifficulty}</div>
      </div>
    </div>
  );
}
