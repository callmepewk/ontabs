// ontabs-play/components/LearnModeTabs.tsx
import { LearnMode } from '../types';

interface LearnModeTabsProps {
  mode: LearnMode;
  onChange: (mode: LearnMode) => void;
}

// Diretiva 011: o braço do instrumento vem primeiro; a highway é o modo jogo, tocado com teclas do computador
const MODES: { key: LearnMode; label: string; icon: string }[] = [
  { key: 'fretboard', label: 'Braço do Instrumento', icon: '🎸' },
  { key: 'game', label: 'Modo Jogo (teclas do computador)', icon: '🎮' },
  { key: 'tab', label: 'Tablatura Integral', icon: '🎼' },
  { key: 'chords', label: 'Acordes Reais', icon: '🎸' },
  { key: 'rhythm', label: 'Levada Rítmica', icon: '🥁' },
  { key: 'mixer', label: 'Mixer de Stems', icon: '🎛️' },
];

export function LearnModeTabs({ mode, onChange }: LearnModeTabsProps) {
  return (
    <div className="otp-learn-tabs" style={{ display: 'flex', gap: 8, justifyContent: 'center', padding: '8px 16px', background: 'rgba(10,10,16,0.6)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
      {MODES.map((m) => (
        <button
          key={m.key}
          data-testid={`learn-tab-${m.key}`}
          className={`otp-learn-tab ${mode === m.key ? 'active' : ''}`}
          onClick={() => onChange(m.key)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '7px 14px',
            fontSize: 12,
            fontWeight: mode === m.key ? 700 : 500,
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          <span>{m.icon}</span>
          <span>{m.label}</span>
        </button>
      ))}
    </div>
  );
}
