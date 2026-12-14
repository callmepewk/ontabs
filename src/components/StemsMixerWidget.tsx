// src/components/StemsMixerWidget.tsx
// Visual Multi-Track Stems Mixer do OnTabs
// Controle individual de ganho, Solo, Mute e Pan estéreo para Voz, Bateria, Baixo e Outros/Guitarras.

import React, { useState } from 'react';
import {
  StemsMixer,
  StemType,
  StemChannelState,
  SelectiveListeningMode,
  SELECTIVE_LISTENING_PRESETS,
} from '@/engine/stemsMixer';

export type StemProvenance =
  | 'STUDIO_MULTITRACK'
  | 'DEMUCS_V4_NEURAL'
  | 'SYNTHESIZED_ACCOMPANIMENT'
  | 'METADATA_ONLY';

export interface StemsMixerWidgetProps {
  onGainChange?: (effectiveGains: Record<StemType, number>) => void;
  stemsAvailable?: boolean;
  provenance?: StemProvenance;
}

export const StemsMixerWidget: React.FC<StemsMixerWidgetProps> = ({
  onGainChange,
  stemsAvailable = true,
  provenance = 'SYNTHESIZED_ACCOMPANIMENT', // Diretiva 007: padrão honesto (antes 'STUDIO_MULTITRACK')
}) => {
  const [mixer] = useState<StemsMixer>(() => new StemsMixer());
  const [channels, setChannels] = useState<StemChannelState[]>(() => mixer.getAllChannels());
  const [selectiveMode, setSelectiveMode] = useState<SelectiveListeningMode>('full_mix');

  function updateMixer() {
    setChannels([...mixer.getAllChannels()]);
    if (onGainChange) {
      onGainChange(mixer.getEffectiveGains());
    }
  }

  function handleSelectiveMode(mode: SelectiveListeningMode) {
    setSelectiveMode(mode);
    mixer.applySelectiveMode(mode);
    updateMixer();
  }

  function handleVolumeChange(id: StemType, val: number) {
    mixer.setVolume(id, val);
    updateMixer();
  }

  function handlePanChange(id: StemType, val: number) {
    mixer.setPan(id, val);
    updateMixer();
  }

  function handleToggleMute(id: StemType) {
    mixer.toggleMute(id);
    updateMixer();
  }

  function handleToggleSolo(id: StemType) {
    mixer.toggleSolo(id);
    updateMixer();
  }

  function handleReset() {
    setSelectiveMode('full_mix');
    mixer.resetAll();
    updateMixer();
  }

  const effectiveGains = mixer.getEffectiveGains();

  return (
    <div
      style={{
        background: '#121216',
        border: '1px solid #27272a',
        borderRadius: 12,
        padding: 20,
        marginBottom: 24,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16, color: '#f4f4f5', display: 'flex', alignItems: 'center', gap: 8 }}>
            🎛️ Mixer de Stems Multi-Track (Isolamento de Instrumentos)
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: '#a1a1aa' }}>
            Isole a guitarra mutando os demais instrumentos, ou remova a guitarra para praticar junto com o resto da banda.
          </p>
        </div>
        <button
          onClick={handleReset}
          style={{
            background: 'transparent',
            border: '1px solid #3f3f46',
            color: '#a1a1aa',
            borderRadius: 6,
            padding: '4px 10px',
            fontSize: 12,
            cursor: 'pointer',
          }}
        >
          Resetar Mixer
        </button>
      </div>

      {/* Modos de Escuta Seletiva (Rhythm / Harmony / Melody / A-B Original) */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
        {(Object.keys(SELECTIVE_LISTENING_PRESETS) as SelectiveListeningMode[]).map((modeKey) => {
          const preset = SELECTIVE_LISTENING_PRESETS[modeKey];
          const active = selectiveMode === modeKey;
          return (
            <button
              key={modeKey}
              type="button"
              onClick={() => handleSelectiveMode(modeKey)}
              title={`${preset.description} (${preset.honestLimitation})`}
              style={{
                background: active ? '#10b981' : '#18181b',
                color: active ? '#000' : '#d4d4d8',
                border: `1px solid ${active ? '#10b981' : '#3f3f46'}`,
                borderRadius: 6,
                padding: '4px 10px',
                fontSize: 11,
                fontWeight: active ? 700 : 500,
                cursor: 'pointer',
              }}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
      {selectiveMode !== 'full_mix' && (
        <div style={{ fontSize: 11, color: '#a1a1aa', marginBottom: 12 }}>
          Nota técnica: {SELECTIVE_LISTENING_PRESETS[selectiveMode].honestLimitation}
        </div>
      )}

      {/* Banner de Proveniência e Transparência Acústica */}
      <div
        style={{
          background:
            provenance === 'STUDIO_MULTITRACK'
              ? 'rgba(16, 185, 129, 0.08)'
              : provenance === 'DEMUCS_V4_NEURAL'
              ? 'rgba(139, 92, 246, 0.08)'
              : provenance === 'SYNTHESIZED_ACCOMPANIMENT'
              ? 'rgba(59, 130, 246, 0.08)'
              : 'rgba(234, 179, 8, 0.08)',
          border: `1px solid ${
            provenance === 'STUDIO_MULTITRACK'
              ? 'rgba(16, 185, 129, 0.25)'
              : provenance === 'DEMUCS_V4_NEURAL'
              ? 'rgba(139, 92, 246, 0.25)'
              : provenance === 'SYNTHESIZED_ACCOMPANIMENT'
              ? 'rgba(59, 130, 246, 0.25)'
              : 'rgba(234, 179, 8, 0.25)'
          }`,
          borderRadius: 6,
          padding: '8px 12px',
          marginBottom: 16,
          fontSize: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <span
          style={{
            fontWeight: 700,
            fontSize: 11,
            padding: '2px 8px',
            borderRadius: 4,
            background:
              provenance === 'STUDIO_MULTITRACK'
                ? '#10b981'
                : provenance === 'DEMUCS_V4_NEURAL'
                ? '#8b5cf6'
                : provenance === 'SYNTHESIZED_ACCOMPANIMENT'
                ? '#3b82f6'
                : '#eab308',
            color: '#000',
            letterSpacing: '0.04em',
          }}
        >
          {provenance === 'STUDIO_MULTITRACK' && '● MULTI-TRACK ESTÚDIO'}
          {provenance === 'DEMUCS_V4_NEURAL' && '● DEMUCS v4 IA'}
          {provenance === 'SYNTHESIZED_ACCOMPANIMENT' && '● ACOMPANHAMENTO SINTÉTICO'}
          {provenance === 'METADATA_ONLY' && '● METADADOS OFICIAIS TOS'}
        </span>
        <span style={{ color: '#a1a1aa', flex: 1, minWidth: 200 }}>
          {provenance === 'STUDIO_MULTITRACK' &&
            'Faixas master isoladas em estúdio com separação acústica física original.'}
          {provenance === 'DEMUCS_V4_NEURAL' &&
            'Separação por rede neural profunda com isolamento acústico baseado em inteligência artificial.'}
          {provenance === 'SYNTHESIZED_ACCOMPANIMENT' &&
            'Faixas de apoio geradas via SoundFont GM e modelagem física para prática da guitarra transcrita (não é separação da gravação original).'}
          {provenance === 'METADATA_ONLY' &&
            'Obra protegida por DRM externo. O mixer controla o arranjo de estudo sincronizado em estrita conformidade com os Termos de Serviço.'}
        </span>
      </div>

      {!stemsAvailable && (
        <div
          style={{
            background: 'rgba(234, 179, 8, 0.1)',
            border: '1px solid rgba(234, 179, 8, 0.3)',
            borderRadius: 6,
            padding: 8,
            marginBottom: 16,
            fontSize: 12,
            color: '#eab308',
          }}
        >
          ℹ️ Esta faixa está reproduzindo o mix original completo. A separação por filtros determinísticos de 4 faixas simula o isolamento no navegador.
        </div>
      )}

      {/* Grid de Canais de Fader */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: 12,
        }}
      >
        {channels.map((ch) => {
          const effectiveGain = effectiveGains[ch.id] ?? 1.0;
          const isSilenced = effectiveGain === 0;

          // Ícones por canal
          const icon =
            ch.id === 'vocals'
              ? '🎤'
              : ch.id === 'drums'
              ? '🥁'
              : ch.id === 'bass'
              ? '🎸'
              : ch.id === 'other'
              ? '⚡'
              : '🎚️';

          return (
            <div
              key={ch.id}
              style={{
                background: '#18181b',
                border: ch.solo ? '1px solid #f59e0b' : ch.muted ? '1px solid #ef4444' : '1px solid #27272a',
                borderRadius: 8,
                padding: 12,
                opacity: isSilenced ? 0.6 : 1,
                transition: 'all 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: '#f4f4f5' }}>
                  {icon} {ch.name.split(' ')[0]}
                </span>
                <span style={{ fontSize: 11, color: isSilenced ? '#ef4444' : '#10b981', fontWeight: 700 }}>
                  {Math.round(ch.volume * 100)}%
                </span>
              </div>

              {/* Botões Solo e Mute */}
              <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                <button
                  onClick={() => handleToggleSolo(ch.id)}
                  style={{
                    flex: 1,
                    padding: '4px 0',
                    fontSize: 11,
                    fontWeight: 700,
                    borderRadius: 4,
                    border: '1px solid #3f3f46',
                    cursor: 'pointer',
                    background: ch.solo ? '#f59e0b' : '#27272a',
                    color: ch.solo ? '#000' : '#d4d4d8',
                  }}
                  title="Solo (ouvir apenas este canal)"
                >
                  SOLO
                </button>
                <button
                  onClick={() => handleToggleMute(ch.id)}
                  style={{
                    flex: 1,
                    padding: '4px 0',
                    fontSize: 11,
                    fontWeight: 700,
                    borderRadius: 4,
                    border: '1px solid #3f3f46',
                    cursor: 'pointer',
                    background: ch.muted ? '#ef4444' : '#27272a',
                    color: ch.muted ? '#fff' : '#d4d4d8',
                  }}
                  title="Mute (silenciar este canal)"
                >
                  MUTE
                </button>
              </div>

              {/* Fader de Volume */}
              <div style={{ marginBottom: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#a1a1aa', marginBottom: 2 }}>
                  <span>Vol</span>
                  <span>{effectiveGain === 0 ? 'MUDO' : `${(effectiveGain * 100).toFixed(0)}%`}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={ch.volume}
                  onChange={(e) => handleVolumeChange(ch.id, parseFloat(e.target.value))}
                  style={{
                    width: '100%',
                    accentColor: ch.solo ? '#f59e0b' : '#10b981',
                    cursor: 'pointer',
                  }}
                />
              </div>

              {/* Pan Estéreo */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#a1a1aa', marginBottom: 2 }}>
                  <span>Pan</span>
                  <span>{ch.pan === 0 ? 'C' : ch.pan < 0 ? `L${Math.round(-ch.pan * 100)}` : `R${Math.round(ch.pan * 100)}`}</span>
                </div>
                <input
                  type="range"
                  min="-1"
                  max="1"
                  step="0.05"
                  value={ch.pan}
                  onChange={(e) => handlePanChange(ch.id, parseFloat(e.target.value))}
                  style={{
                    width: '100%',
                    accentColor: '#38bdf8',
                    cursor: 'pointer',
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

