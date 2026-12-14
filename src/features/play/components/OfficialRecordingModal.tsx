// src/features/play/components/OfficialRecordingModal.tsx
// OnTabs 2.1 — Modal de Identidade da Gravação Original (Camada A - Seção 3.1 do Mandato)
//
// Identifica a gravação específica e fornece ao usuário um acesso externo oficial e seguro:
// - Título, artista, álbum ou single
// - Ano da edição original vs ano de remasterização
// - Versão da gravação (Estúdio Original)
// - Duração oficial da gravação comercial
// - Capa oficial
// - Link oficial e seguro para ouvir a gravação (Spotify / Apple Music / YouTube Music)
// - Identificação da fonte e código ISRC oficial
// - Declaração de soberania legal: OnTabs não faz streaming pirata de áudio comercial.

import React from 'react';

export interface OfficialRecordingDetails {
  title: string;
  artist: string;
  album?: string;
  releaseYear?: number;
  isrc?: string;
  officialDurationSeconds?: number;
  practiceDurationSeconds?: number;
  officialUrl?: string;
  officialPlatform?: string;
  coverUrl?: string;
  versionType?: 'ORIGINAL_STUDIO' | 'REMASTER' | 'LIVE' | 'COVER';
}

interface OfficialRecordingModalProps {
  details: OfficialRecordingDetails;
  isOpen: boolean;
  onClose: () => void;
}

export const OfficialRecordingModal: React.FC<OfficialRecordingModalProps> = ({
  details,
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;

  const formatSeconds = (sec?: number) => {
    if (!sec) return '—';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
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
          maxWidth: 520,
          width: '100%',
          padding: 24,
          boxShadow: '0 20px 40px rgba(0,0,0,0.6)',
          position: 'relative',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Camada A · Gravação Fonográfica Oficial
            </div>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#f4f4f5', margin: '4px 0 0' }}>
              {details.title}
            </h2>
            <div style={{ fontSize: 13, color: '#a1a1aa' }}>
              {details.artist} {details.releaseYear ? `(${details.releaseYear})` : ''}
            </div>
          </div>
          <button
            onClick={onClose}
            data-testid="close-official-modal-btn"
            style={{
              background: 'transparent',
              border: 'none',
              color: '#a1a1aa',
              fontSize: 18,
              cursor: 'pointer',
              padding: 4,
            }}
          >
            ✕
          </button>
        </div>

        <div style={{ display: 'flex', gap: 16, marginBottom: 16 }}>
          {details.coverUrl ? (
            <img
              src={details.coverUrl}
              alt={details.title}
              style={{ width: 90, height: 90, borderRadius: 8, objectFit: 'cover', border: '1px solid #3f3f46' }}
            />
          ) : (
            <div
              style={{
                width: 90,
                height: 90,
                borderRadius: 8,
                backgroundColor: '#27272a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 32,
              }}
            >
              🎵
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
            {/* V-01: só o que veio de metadado real (antes: "ISRC-BR-BMG-1964", "Gravação Original de Estúdio" e álbum fixos) */}
            {details.album && (
              <div>
                <span style={{ color: '#a1a1aa' }}>Álbum: </span>
                <span style={{ color: '#e4e4e7', fontWeight: 600 }}>{details.album}</span>
              </div>
            )}
            {details.isrc && (
              <div>
                <span style={{ color: '#a1a1aa' }}>Código ISRC: </span>
                <code style={{ color: '#3ddc97', background: 'rgba(61, 220, 151, 0.1)', padding: '1px 6px', borderRadius: 4 }}>{details.isrc}</code>
              </div>
            )}
            {details.versionType && (
              <div>
                <span style={{ color: '#a1a1aa' }}>Versão: </span>
                <span style={{ color: '#f59e0b', fontWeight: 600 }}>{details.versionType === 'REMASTER' ? 'Remaster' : 'Gravação original'}</span>
              </div>
            )}
            <div>
              <span style={{ color: '#a1a1aa' }}>Duração Oficial: </span>
              <span style={{ color: '#e4e4e7', fontWeight: 700 }}>
                {details.officialDurationSeconds ? formatSeconds(details.officialDurationSeconds) : 'não informada'}
              </span>
              {details.practiceDurationSeconds && (
                <span style={{ color: '#a1a1aa', fontSize: 11 }}>
                  {' '}(Arranjo de Prática: {formatSeconds(details.practiceDurationSeconds)})
                </span>
              )}
            </div>
          </div>
        </div>

        <div
          style={{
            backgroundColor: 'rgba(56, 189, 248, 0.08)',
            border: '1px solid rgba(56, 189, 248, 0.25)',
            borderRadius: 8,
            padding: 12,
            marginBottom: 16,
            fontSize: 11,
            lineHeight: 1.5,
            color: '#cbd5e1',
          }}
        >
          <strong style={{ color: '#38bdf8' }}>⚖️ Conformidade Legal & Direitos:</strong> O OnTabs não armazena,
          redistribui ou hospeda cópias não autorizadas de gravações fonográficas comerciais. O acesso à música
          original deve ser realizado através das plataformas oficiais licenciadas abaixo.
        </div>

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button
            onClick={onClose}
            style={{
              padding: '8px 16px',
              borderRadius: 6,
              background: '#27272a',
              border: '1px solid #3f3f46',
              color: '#d4d4d8',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Fechar
          </button>

          {details.officialUrl ? (
            <a
              href={details.officialUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="external-official-link-btn"
              style={{
                padding: '8px 16px',
                borderRadius: 6,
                background: '#10b981',
                border: 'none',
                color: '#ffffff',
                fontSize: 12,
                fontWeight: 700,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <span>Ouvir no {details.officialPlatform || 'Spotify'}</span>
              <span>↗</span>
            </a>
          ) : (
            <a
              href={`https://open.spotify.com/search/${encodeURIComponent(`${details.title} ${details.artist}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="external-official-link-btn"
              style={{
                padding: '8px 16px',
                borderRadius: 6,
                background: '#10b981',
                border: 'none',
                color: '#ffffff',
                fontSize: 12,
                fontWeight: 700,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span>Buscar no Spotify Oficial</span>
              <span>↗</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
