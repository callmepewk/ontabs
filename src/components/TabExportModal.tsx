// src/components/TabExportModal.tsx
// Modal de exportação de tablatura e dados musicais do OnTabs 2.0
// Suporte a Versão Completa e Simplificada, PDF para Impressão, ASCII, MusicXML 3.1 e MIDI.

import React, { useState } from 'react';
import { Tab } from '@/types/domain';
import { exportToAsciiTab, exportToMusicXml, exportToMidi, exportToPdf, printTabToPdf, downloadFile } from '@/engine/tabExport';
import { Button } from '@/components/ui';

export interface TabExportModalProps {
  tab: Tab;
  isOpen: boolean;
  onClose: () => void;
}

export const TabExportModal: React.FC<TabExportModalProps> = ({ tab, isOpen, onClose }) => {
  const [copiedAscii, setCopiedAscii] = useState(false);
  const [isSimplified, setIsSimplified] = useState(false);

  if (!isOpen) return null;

  const baseFileName = (tab.title || 'tablatura')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_');

  function handleDownloadAscii() {
    const text = exportToAsciiTab(tab, { simplified: isSimplified });
    downloadFile(text, `${baseFileName}_${isSimplified ? 'simplificada' : 'completa'}.txt`, 'text/plain;charset=utf-8');
  }

  function handleCopyAscii() {
    const text = exportToAsciiTab(tab, { simplified: isSimplified });
    navigator.clipboard.writeText(text).then(() => {
      setCopiedAscii(true);
      setTimeout(() => setCopiedAscii(false), 2500);
    });
  }

  function handlePrintPdf() {
    printTabToPdf(tab, { simplified: isSimplified });
  }

  function handleDownloadPdf() {
    const pdfBytes = exportToPdf(tab, { simplified: isSimplified });
    downloadFile(pdfBytes, `${baseFileName}.pdf`, 'application/pdf');
  }

  function handleDownloadMusicXml() {
    const xml = exportToMusicXml(tab);
    downloadFile(xml, `${baseFileName}.musicxml`, 'application/vnd.recordare.musicxml+xml');
  }

  function handleDownloadMidi() {
    const midi = exportToMidi(tab);
    downloadFile(midi, `${baseFileName}.mid`, 'audio/midi');
  }

  function handleDownloadJson() {
    const json = JSON.stringify(tab, null, 2);
    downloadFile(json, `${baseFileName}.json`, 'application/json');
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: '#121216',
          border: '1px solid #27272a',
          borderRadius: 12,
          padding: 24,
          maxWidth: 540,
          width: '100%',
          boxShadow: '0 20px 40px rgba(0,0,0,0.5)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 18, color: '#f4f4f5' }}>📥 Exportar Tablatura Profissional</h3>
          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#a1a1aa',
              fontSize: 20,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        {/* Seletor de Arranjo: Completo vs Simplificado */}
        <div style={{ display: 'flex', background: '#18181b', borderRadius: 8, padding: 3, border: '1px solid #27272a', marginBottom: 16 }}>
          <button
            onClick={() => setIsSimplified(false)}
            style={{
              flex: 1,
              background: !isSimplified ? '#27272a' : 'transparent',
              color: !isSimplified ? '#10b981' : '#a1a1aa',
              border: 'none',
              borderRadius: 6,
              padding: '8px 12px',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Versão Completa (Fidelidade Original)
          </button>
          <button
            onClick={() => setIsSimplified(true)}
            style={{
              flex: 1,
              background: isSimplified ? '#10b981' : 'transparent',
              color: isSimplified ? '#000' : '#a1a1aa',
              border: 'none',
              borderRadius: 6,
              padding: '8px 12px',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Versão Simplificada (Para Praticar)
          </button>
        </div>

        <p style={{ color: '#a1a1aa', fontSize: 12, marginBottom: 18, lineHeight: 1.5 }}>
          {isSimplified
            ? 'A versão simplificada reduz ornamentos rápidos e foca na harmonia e ritmo essenciais para iniciantes.'
            : 'A versão completa preserva todas as notas, levadas, acordes e digitações originais.'}
        </p>

        <div style={{ display: 'grid', gap: 10 }}>
          {/* Opção 1: PDF Binário Canônico e Impressão A4 */}
          <div
            style={{
              background: '#18181b',
              border: '1px solid #3f3f46',
              borderRadius: 8,
              padding: 12,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <div>
              <div style={{ fontWeight: 600, color: '#f59e0b', fontSize: 13 }}>📄 Documento PDF Oficial (.pdf)</div>
              <div style={{ color: '#71717a', fontSize: 11 }}>Arquivo binário PDF 1.4 vetorizado em A4 com partitura, levada e acordes</div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <Button variant="primary" onClick={handleDownloadPdf} style={{ padding: '6px 12px', fontSize: 12, background: '#f59e0b', color: '#000', fontWeight: 700 }}>
                Baixar PDF
              </Button>
              <Button variant="secondary" onClick={handlePrintPdf} style={{ padding: '6px 10px', fontSize: 12, border: '1px solid #3f3f46' }}>
                🖨️ Imprimir
              </Button>
            </div>
          </div>

          {/* Opção 2: ASCII Tab */}
          <div
            style={{
              background: '#18181b',
              border: '1px solid #27272a',
              borderRadius: 8,
              padding: 12,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <div style={{ fontWeight: 600, color: '#10b981', fontSize: 13 }}>📄 Tablatura de Texto (ASCII)</div>
              <div style={{ color: '#71717a', fontSize: 11 }}>Inclui diagrama de levada, compassos e afinação</div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <Button variant="secondary" onClick={handleCopyAscii} style={{ padding: '6px 10px', fontSize: 11 }}>
                {copiedAscii ? '✓ Copiado!' : 'Copiar'}
              </Button>
              <Button variant="primary" onClick={handleDownloadAscii} style={{ padding: '6px 10px', fontSize: 11 }}>
                Baixar .txt
              </Button>
            </div>
          </div>

          {/* Opção 3: MusicXML */}
          <div
            style={{
              background: '#18181b',
              border: '1px solid #27272a',
              borderRadius: 8,
              padding: 12,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <div style={{ fontWeight: 600, color: '#38bdf8', fontSize: 13 }}>🎼 MusicXML 3.1</div>
              <div style={{ color: '#71717a', fontSize: 11 }}>Para Guitar Pro, MuseScore, Sibelius e Finale</div>
            </div>
            <Button variant="primary" onClick={handleDownloadMusicXml} style={{ padding: '6px 12px', fontSize: 11 }}>
              Baixar .musicxml
            </Button>
          </div>

          {/* Opção 4: MIDI */}
          <div
            style={{
              background: '#18181b',
              border: '1px solid #27272a',
              borderRadius: 8,
              padding: 12,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <div style={{ fontWeight: 600, color: '#c084fc', fontSize: 13 }}>🎹 Arquivo MIDI Padrão</div>
              <div style={{ color: '#71717a', fontSize: 11 }}>Trilhas com tempo e velocity para DAWs e sintetizadores</div>
            </div>
            <Button variant="primary" onClick={handleDownloadMidi} style={{ padding: '6px 12px', fontSize: 11 }}>
              Baixar .mid
            </Button>
          </div>

          {/* Opção 5: JSON */}
          <div
            style={{
              background: '#18181b',
              border: '1px solid #27272a',
              borderRadius: 8,
              padding: 12,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <div style={{ fontWeight: 600, color: '#a855f7', fontSize: 13 }}>💾 Projeto OnTabs (JSON)</div>
              <div style={{ color: '#71717a', fontSize: 11 }}>Backup completo da tablatura, afinação, BPM e seções</div>
            </div>
            <Button variant="secondary" onClick={handleDownloadJson} style={{ padding: '6px 12px', fontSize: 11 }}>
              Baixar .json
            </Button>
          </div>
        </div>

        <div style={{ marginTop: 18, textAlign: 'right' }}>
          <Button variant="secondary" onClick={onClose}>
            Fechar
          </Button>
        </div>
      </div>
    </div>
  );
};
