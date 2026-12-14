// src/features/play/components/EqualizerModal.tsx
// OnTabs 2.1 — Equalizador Automático & Proteção contra Clipping (Seção 8 do Mandato)
//
// Tratamento sonoro profissional que preserva a identidade do instrumento:
// - Perfis automáticos calibrados por instrumento (Violão Nylon, Aço, Clean, Crunch, Baixo 4c, Baixo 5c, Contrabaixo)
// - Controles paramétricos manuais de graves (100 Hz), médios (2.2 kHz) e agudos (5 kHz)
// - Compressor e Limiter de pico ativo em -6 dB para headroom e dinâmica sem distorção

import React, { useState, useEffect } from 'react';
import { AudioEngine, EqualizerSettings } from '../audioEngine';

interface EqualizerModalProps {
  audio: AudioEngine;
  isOpen: boolean;
  onClose: () => void;
  selectedInstrument?: string;
}

export const EqualizerModal: React.FC<EqualizerModalProps> = ({
  audio,
  isOpen,
  onClose,
  selectedInstrument,
}) => {
  const [eq, setEq] = useState<EqualizerSettings>(() => audio.getEqualizerSettings());
  const [activePreset, setActivePreset] = useState<string>('custom');

  useEffect(() => {
    if (isOpen) {
      setEq(audio.getEqualizerSettings());
    }
  }, [isOpen, audio]);

  if (!isOpen) return null;

  const handleLowChange = (val: number) => {
    const next = { ...eq, lowGain: val };
    setEq(next);
    audio.setEqualizer({ lowGain: val });
    setActivePreset('custom');
  };

  const handleMidChange = (val: number) => {
    const next = { ...eq, midGain: val };
    setEq(next);
    audio.setEqualizer({ midGain: val });
    setActivePreset('custom');
  };

  const handleHighChange = (val: number) => {
    const next = { ...eq, highGain: val };
    setEq(next);
    audio.setEqualizer({ highGain: val });
    setActivePreset('custom');
  };

  const handleMasterChange = (val: number) => {
    const next = { ...eq, masterGain: val };
    setEq(next);
    audio.setEqualizer({ masterGain: val });
  };

  const applyPreset = (presetId: string) => {
    setActivePreset(presetId);
    audio.applyInstrumentEqProfile(presetId);
    setEq(audio.getEqualizerSettings());
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: '#18181b',
          border: '1px solid #3f3f46',
          borderRadius: 12,
          maxWidth: 480,
          width: '100%',
          padding: 22,
          boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#3ddc97', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Processador de Áudio & Dinâmica
            </div>
            <h3 style={{ margin: '2px 0 0', fontSize: 17, color: '#f4f4f5' }}>
              Equalizador Automático Master
            </h3>
            {selectedInstrument && (
              <div style={{ fontSize: 11, color: '#3ddc97', marginTop: 2 }}>
                Perfil Ativo: {selectedInstrument}
              </div>
            )}
          </div>
          <button
            onClick={onClose}
            data-testid="close-eq-modal-btn"
            style={{
              background: 'transparent',
              border: 'none',
              color: '#a1a1aa',
              fontSize: 18,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        {/* Presets por Instrumento */}
        <div style={{ marginBottom: 18 }}>
          <div style={{ fontSize: 11, color: '#a1a1aa', marginBottom: 8, textTransform: 'uppercase' }}>
            Presets de Calibração Tímbrica:
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[
              { id: 'nylon', label: 'Violão Nylon' },
              { id: 'steel', label: 'Violão Aço' },
              { id: 'clean', label: 'Guitarra Clean' },
              { id: 'crunch', label: 'Guitarra Crunch' },
              { id: 'bass', label: 'Baixo 4c' },
              { id: '5_bass', label: 'Baixo 5c' },
              { id: 'upright', label: 'Contrabaixo' },
              { id: 'flat', label: 'Plano (0 dB)' },
            ].map((p) => {
              const active = activePreset === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => applyPreset(p.id)}
                  data-testid={`eq-preset-${p.id}`}
                  style={{
                    padding: '4px 8px',
                    borderRadius: 4,
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                    background: active ? 'rgba(61, 220, 151, 0.25)' : '#27272a',
                    border: active ? '1px solid #3ddc97' : '1px solid #3f3f46',
                    color: active ? '#3ddc97' : '#d4d4d8',
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Faders de 3 Bandas */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 18 }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
              <span style={{ color: '#d4d4d8' }}>Graves (Low Shelf @ 100 Hz):</span>
              <span style={{ color: '#38bdf8', fontWeight: 700 }}>{eq.lowGain > 0 ? `+${eq.lowGain.toFixed(1)}` : eq.lowGain.toFixed(1)} dB</span>
            </div>
            <input
              type="range"
              min="-12"
              max="12"
              step="0.5"
              value={eq.lowGain}
              onChange={(e) => handleLowChange(parseFloat(e.target.value))}
              style={{ width: '100%', accentColor: '#38bdf8' }}
            />
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
              <span style={{ color: '#d4d4d8' }}>Médios (Peaking @ 2.2 kHz):</span>
              <span style={{ color: '#3ddc97', fontWeight: 700 }}>{eq.midGain > 0 ? `+${eq.midGain.toFixed(1)}` : eq.midGain.toFixed(1)} dB</span>
            </div>
            <input
              type="range"
              min="-12"
              max="12"
              step="0.5"
              value={eq.midGain}
              onChange={(e) => handleMidChange(parseFloat(e.target.value))}
              style={{ width: '100%', accentColor: '#3ddc97' }}
            />
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
              <span style={{ color: '#d4d4d8' }}>Agudos (High Shelf @ 5 kHz):</span>
              <span style={{ color: '#ffd166', fontWeight: 700 }}>{eq.highGain > 0 ? `+${eq.highGain.toFixed(1)}` : eq.highGain.toFixed(1)} dB</span>
            </div>
            <input
              type="range"
              min="-12"
              max="12"
              step="0.5"
              value={eq.highGain}
              onChange={(e) => handleHighChange(parseFloat(e.target.value))}
              style={{ width: '100%', accentColor: '#ffd166' }}
            />
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 4 }}>
              <span style={{ color: '#d4d4d8' }}>Volume Master:</span>
              <span style={{ color: '#e4e4e7', fontWeight: 700 }}>{Math.round(eq.masterGain * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1.5"
              step="0.05"
              value={eq.masterGain}
              onChange={(e) => handleMasterChange(parseFloat(e.target.value))}
              style={{ width: '100%', accentColor: '#e4e4e7' }}
            />
          </div>
        </div>

        {/* Status do Limiter */}
        <div
          style={{
            background: 'rgba(39, 39, 42, 0.6)',
            border: '1px solid #3f3f46',
            borderRadius: 6,
            padding: '8px 12px',
            fontSize: 11,
            color: '#a1a1aa',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#3ddc97', display: 'inline-block' }} />
            <span>DynamicsCompressorNode Ativo</span>
          </div>
          <span style={{ color: '#3ddc97', fontWeight: 700 }}>Zero-Clipping (Ceiling -6dB)</span>
        </div>
      </div>
    </div>
  );
};
