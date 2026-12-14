// src/pages/ConverterPage.tsx
// Página de Conversão e Análise de Música para Tablatura do Ontabs

import React, { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { CONVERSION_PIPELINE_STEPS, conversionService, ConversionStage } from '@/services/conversionService';
import { authService, EntitlementInfo } from '@/services/authService';
import { Instrument } from '@/types/domain';
import { tabService } from '@/services/tabService';
import { parseMidi, midiToTab, MidiParseError } from '@/engine/midiImport';
import { parseAsciiTab, AsciiTabParseError } from '@/engine/asciiTabImport';
import { parseMusicXml, MusicXmlParseError } from '@/engine/musicXmlCodec';
import { Button, Card, Skeleton } from '@/components/ui';

const INSTRUMENTS: { key: Instrument; label: string; icon: string }[] = [
  { key: 'guitar', label: 'Guitarra', icon: '🎸' },
  { key: 'acoustic_guitar', label: 'Violão', icon: '🪕' },
  { key: 'bass', label: 'Baixo', icon: '🎻' },
  { key: 'ukulele', label: 'Ukulele', icon: '🌴' },
];

export function ConverterPage() {
  const [instrument, setInstrument] = useState<Instrument>('guitar');
  const [error, setError] = useState<string | null>(null);
  const [entitlement, setEntitlement] = useState<EntitlementInfo | null>(null);
  const [loadingEntitlement, setLoadingEntitlement] = useState(true);
  const [currentStage, setCurrentStage] = useState<ConversionStage | null>(null);
  const [progress, setProgress] = useState(0);
  const [converting, setConverting] = useState(false);
  const [externalUrl, setExternalUrl] = useState('');
  const [externalMeta, setExternalMeta] = useState<any | null>(null);
  const [resolvingUrl, setResolvingUrl] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    authService
      .getEntitlementStatus()
      .then((data) => {
        setEntitlement(data);
      })
      .catch(() => null)
      .finally(() => {
        setLoadingEntitlement(false);
      });
  }, []);

  async function handleResolveUrl() {
    if (!externalUrl.trim()) return;
    setError(null);
    setResolvingUrl(true);
    setExternalMeta(null);

    try {
      const res = await fetch('/api/connectors/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: externalUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao validar link.');
      setExternalMeta(data);
    } catch (err: any) {
      setError(err?.message || 'Link inválido.');
    } finally {
      setResolvingUrl(false);
    }
  }

  /**
   * Importação simbólica de MIDI (.mid/.midi): não passa pela transcrição de áudio.
   * As alturas e tempos vêm do arquivo; corda/casa vêm do otimizador de digitação.
   */
  async function processMidiFile(file: File) {
    setError(null);
    setConverting(true);
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error('Arquivo MIDI maior que 8 MB.');
      const parsed = parseMidi(new Uint8Array(await file.arrayBuffer()));
      if (parsed.notes.length === 0) throw new Error('O arquivo MIDI não contém notas.');
      const title = file.name.replace(/\.(mid|midi)$/i, '');
      const { tab, warnings } = midiToTab(parsed, {
        id: `tab_midi_${Date.now()}`,
        title,
        instrument,
      });
      if (tab.notes.length === 0) throw new Error(`Nenhuma nota do MIDI cabe em ${instrument}. ${warnings.join(' ')}`);
      const saved = await tabService.save(tab);
      if (warnings.length) console.warn('[OnTabs] Importação MIDI:', warnings);
      navigate(`/tab/${saved.id}`);
    } catch (err: unknown) {
      const msg = err instanceof MidiParseError
        ? `Arquivo MIDI inválido: ${err.message}`
        : err instanceof Error ? err.message : 'Falha ao importar MIDI.';
      setError(msg);
    } finally {
      setConverting(false);
    }
  }

  /** Importação de tablatura ASCII (.txt/.tab). Ritmo exato só no formato OnTabs; genérico é aproximado e avisado. */
  async function processAsciiFile(file: File) {
    setError(null);
    setConverting(true);
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('Arquivo de tablatura maior que 2 MB.');
      const { tab, warnings } = parseAsciiTab(await file.text(), {
        id: `tab_ascii_${Date.now()}`,
        title: file.name.replace(/\.(txt|tab)$/i, ''),
        instrument,
      });
      const saved = await tabService.save(tab);
      if (warnings.length) console.warn('[OnTabs] Importação ASCII:', warnings);
      navigate(`/tab/${saved.id}`);
    } catch (err: unknown) {
      setError(err instanceof AsciiTabParseError
        ? `Tablatura inválida: ${err.message}`
        : err instanceof Error ? err.message : 'Falha ao importar tablatura.');
    } finally {
      setConverting(false);
    }
  }

  /** Importação MusicXML (.musicxml/.xml, não compactado). Diretiva 006. */
  async function processMusicXmlFile(file: File) {
    setError(null);
    setConverting(true);
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('Arquivo MusicXML maior que 5 MB.');
      const { tab, warnings } = parseMusicXml(await file.text(), { id: `tab_mxml_${Date.now()}`, instrument });
      if (tab.notes.length === 0) throw new Error(`Nenhuma nota do MusicXML cabe em ${instrument}. ${warnings.join(' ')}`);
      const saved = await tabService.save(tab);
      if (warnings.length) console.warn('[OnTabs] Importação MusicXML:', warnings);
      navigate(`/tab/${saved.id}`);
    } catch (err: unknown) {
      setError(err instanceof MusicXmlParseError
        ? `MusicXML inválido: ${err.message}`
        : err instanceof Error ? err.message : 'Falha ao importar MusicXML.');
    } finally {
      setConverting(false);
    }
  }

  async function processFile(file: File) {
    // V-06: .mxl (MusicXML compactado) não é suportado pelo leitor; antes o seletor aceitava e falhava depois
    if (/\.mxl$/i.test(file.name)) {
      setError('Arquivos .mxl (MusicXML compactado) não são suportados. Exporte como .musicxml ou .xml sem compactação.');
      return;
    }
    // V-06: importar tablatura salva na conta; visitante recebia um 401 sem explicação
    if (/\.(musicxml|xml|mid|midi|txt|tab)$/i.test(file.name) && !authService.hasSession()) {
      setError('Para importar MIDI, MusicXML ou tablatura em texto, entre na sua conta (a tablatura é salva na sua biblioteca).');
      return;
    }
    if (/\.(musicxml|xml)$/i.test(file.name)) return processMusicXmlFile(file);
    if (/\.(mid|midi)$/i.test(file.name)) return processMidiFile(file);
    if (/\.(txt|tab)$/i.test(file.name)) return processAsciiFile(file);
    setError(null);
    setConverting(true);

    try {
      // Validação soberana de Magic Bytes no servidor antes de decodificar
      const sampleChunk = await file.slice(0, 1024 * 32).arrayBuffer();
      const uint8 = new Uint8Array(sampleChunk);
      let binaryStr = '';
      for (let i = 0; i < uint8.length; i++) binaryStr += String.fromCharCode(uint8[i]);
      const base64Data = btoa(binaryStr);

      const valRes = await fetch('/api/media/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, dataBase64: base64Data, sampleOnly: file.size > sampleChunk.byteLength }),
      });
      const val = await valRes.json();
      if (!valRes.ok || !val.isValid) {
        throw new Error(val.error || 'Arquivo de mídia com assinatura binária inválida ou corrompida.');
      }

      const job = await conversionService.startConversion(file, instrument, (stage, p) => {
        setCurrentStage(stage);
        setProgress(p);
      });

      if (job.resultTabId) {
        navigate(`/tab/${job.resultTabId}`);
      }
    } catch (err: any) {
      setError(err?.message || 'Falha ao processar arquivo.');
      authService.getEntitlementStatus().then(setEntitlement).catch(() => null);
    } finally {
      setConverting(false);
    }
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await processFile(file);
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave() {
    setIsDragging(false);
  }

  async function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && !(converting || (entitlement && !entitlement.isAuthorized))) {
      await processFile(file);
    }
  }


  const isUploadDisabled = Boolean(converting || (entitlement && !entitlement.isAuthorized));

  return (
    <div className="page" style={{ maxWidth: 920, margin: '0 auto' }}>
      <header style={{ marginBottom: 28 }}>
        <h1 className="page-title">Converter Música em Tablatura</h1>
        <p className="page-subtitle" style={{ marginBottom: 20 }}>
          Envie seu áudio e nosso motor musical analisa ritmo, BPM, tonalidade, acordes e dedilhados para gerar tablaturas reais.
        </p>
      </header>

      {/* Banner de Entitlement e Acesso */}
      {loadingEntitlement ? (
        <Card elevation={1} style={{ padding: 16, marginBottom: 24 }}>
          <Skeleton height="20px" width="60%" />
        </Card>
      ) : entitlement ? (
        <Card
          elevation={1}
          style={{
            padding: '14px 18px',
            marginBottom: 24,
            background: entitlement.isAuthorized ? 'rgba(16, 185, 129, 0.08)' : 'rgba(239, 68, 68, 0.08)',
            border: `1px solid ${entitlement.isAuthorized ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ fontSize: 13, lineHeight: 1.5 }}>
            {entitlement.accessState === 'FREE_USE_AVAILABLE' && (
              <span>
                <strong style={{ color: 'var(--accent-primary)' }}>Uso Gratuito Disponível</strong>: você pode realizar 1 análise completa sem cadastro.
              </span>
            )}
            {entitlement.accessState === 'FREE_USE_CONSUMED' && (
              <span style={{ color: 'var(--accent-coral)' }}>
                <strong>Cota Gratuita Consumida</strong>: sua degustação gratuita foi utilizada. Cadastre-se para liberar 7 dias de trial Pro completo.
              </span>
            )}
            {entitlement.accessState === 'TRIAL_ACTIVE' && (
              <span style={{ color: 'var(--text-primary)' }}>
                <strong>Trial Pro Ativo</strong>: {entitlement.remainingTrialHours} horas restantes no seu teste gratuito de 7 dias.
              </span>
            )}
            {entitlement.accessState === 'SUBSCRIPTION_ACTIVE' && (
              <span style={{ color: 'var(--text-primary)' }}>
                ✓ <strong>Plano {entitlement.plan.name} Ativo</strong>: análises liberadas no seu plano.
              </span>
            )}
          </div>

          {!entitlement.isAuthorized && (
            <Link to="/register">
              <Button variant="primary" size="sm">
                Ativar 7 Dias Grátis
              </Button>
            </Link>
          )}
        </Card>
      ) : null}

      {/* Seletor de Instrumento */}
      <Card elevation={1} style={{ marginBottom: 24 }}>
        <strong style={{ fontSize: 14, color: 'var(--text-primary)', display: 'block', marginBottom: 10 }}>
          Instrumento de Destino
        </strong>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {INSTRUMENTS.map((i) => (
            <Button
              key={i.key}
              variant={instrument === i.key ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setInstrument(i.key)}
            >
              <span>{i.icon}</span>
              <span>{i.label}</span>
            </Button>
          ))}
        </div>
      </Card>

      {/* Fontes de Entrada */}
      <div className="card-grid" style={{ marginBottom: 24 }}>
        {/* Dropzone e Upload de Arquivo */}
        <Card
          elevation={1}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          style={{
            border: isDragging ? '2px dashed var(--accent-primary)' : '1px dashed var(--border-default)',
            background: isDragging ? 'rgba(99, 102, 241, 0.08)' : 'var(--surface-base)',
            transition: 'all var(--duration-fast) var(--ease-spring)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <strong style={{ fontSize: 15, color: 'var(--text-primary)' }}>Upload de Arquivo de Áudio</strong>
            <p style={{ color: 'var(--text-secondary)', fontSize: 13, margin: '8px 0 16px', lineHeight: 1.5 }}>
              Arraste e solte ou selecione MP3, WAV, OGG ou MP4 com direitos autorizados de uso. Análise soberana local.
            </p>
          </div>

          <div>
            <label
              style={{
                display: 'inline-block',
                width: '100%',
                padding: '12px',
                textAlign: 'center',
                borderRadius: 'var(--radius-md)',
                background: isUploadDisabled ? 'var(--surface-overlay)' : 'var(--surface-elevated)',
                border: '1px solid var(--border-default)',
                color: isUploadDisabled ? 'var(--text-muted)' : 'var(--text-primary)',
                fontSize: 13,
                fontWeight: 600,
                cursor: isUploadDisabled ? 'not-allowed' : 'pointer',
                transition: 'all var(--duration-fast) var(--ease-spring)',
              }}
            >
              📁 Selecionar Arquivo do Computador
              <input
                type="file"
                accept="audio/*,video/mp4,.mid,.midi,audio/midi,.txt,.tab,.musicxml,.xml"
                disabled={isUploadDisabled}
                onChange={handleUpload}
                style={{ display: 'none' }}
              />
            </label>
          </div>
        </Card>

        {/* Demonstração: antes chamava a conversão SEM áudio nem notas (tab vazia, consumia a cota). Agora abre a demo real do Play. */}
        <Card elevation={1} style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <strong style={{ fontSize: 15, color: 'var(--text-primary)' }}>Demonstração Instantânea</strong>
            <p style={{ color: 'var(--text-secondary)', fontSize: 13, margin: '8px 0 16px', lineHeight: 1.5 }}>
              Experimente o OnTabs Play com uma demonstração pronta (padrão rítmico com áudio sintetizado). Não consome análises.
            </p>
          </div>
          <Button variant="secondary" onClick={() => navigate('/play')} style={{ width: '100%' }}>
            Abrir demonstração no Play
          </Button>
        </Card>

        {/* Importar por Link Externo */}
        <Card elevation={1} style={{ gridColumn: 'span 2' }}>
          <strong style={{ fontSize: 15, color: 'var(--text-primary)' }}>Importar por Link (YouTube / Spotify)</strong>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13, margin: '8px 0 14px', lineHeight: 1.5 }}>
            Reconhece links do YouTube ou Spotify e guarda a referência. O OnTabs não baixa nem transcreve o áudio desses serviços (os termos de uso não permitem).
          </p>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input
              type="text"
              placeholder="https://www.youtube.com/watch?v=... ou https://open.spotify.com/track/..."
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
              disabled={resolvingUrl}
              style={{
                flex: 1,
                minWidth: '240px',
                padding: '10px 14px',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border-default)',
                background: 'var(--surface-elevated)',
                color: 'var(--text-primary)',
                fontSize: 13,
                outline: 'none',
              }}
            />
            <Button
              variant="secondary"
              disabled={resolvingUrl || !externalUrl.trim()}
              isLoading={resolvingUrl}
              onClick={handleResolveUrl}
            >
              Validar Link
            </Button>
          </div>

          {externalMeta && (
            <div
              style={{
                background: 'rgba(59, 130, 246, 0.08)',
                border: '1px solid rgba(59, 130, 246, 0.3)',
                borderRadius: 'var(--radius-md)',
                padding: 14,
                marginTop: 14,
                fontSize: 13,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>{externalMeta.title}</strong>{' '}
                  <span style={{ color: 'var(--text-secondary)', fontSize: 12 }}>({externalMeta.provider?.toUpperCase()})</span>
                </div>
                {externalMeta.accessMode && (
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 'var(--radius-pill)',
                      background: 'rgba(239, 68, 68, 0.2)',
                      color: 'var(--accent-coral)',
                      border: '1px solid rgba(239, 68, 68, 0.35)',
                    }}
                  >
                    {externalMeta.accessMode}
                  </span>
                )}
              </div>
              {externalMeta.artist && (
                <div style={{ color: 'var(--text-secondary)', marginTop: 4 }}>
                  Artista: <strong>{externalMeta.artist}</strong> {externalMeta.album ? `| Álbum: ${externalMeta.album}` : ''}
                </div>
              )}
              <div style={{ color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.4, fontSize: 12 }}>
                {externalMeta.message}
              </div>
            </div>
          )}
        </Card>

        {/* Diretiva Mestre (V-02): o "Catálogo Verificado para Teste Rápido" convertia só o TÍTULO da obra (sem áudio): tab vazia que consumia a cota. Retirado. */}
      </div>

      {/* Visualização de Progresso do Pipeline */}
      {converting && (
        <Card
          elevation={2}
          style={{
            marginBottom: 24,
            borderColor: 'var(--border-focus)',
            boxShadow: 'var(--shadow-md)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>Processando Música...</strong>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--accent-primary)' }}>{progress}%</span>
          </div>
          <div
            style={{
              width: '100%',
              height: 6,
              background: 'var(--surface-overlay)',
              borderRadius: 'var(--radius-sm)',
              marginTop: 12,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${progress}%`,
                height: '100%',
                background: 'var(--accent-strong)',
                transition: 'width 0.3s ease',
              }}
            />
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 10, marginBottom: 0 }}>
            Etapa atual: <strong style={{ color: 'var(--text-primary)' }}>{currentStage}</strong>
          </p>
        </Card>
      )}

      {/* Etapas Arquiteturais do Pipeline */}
      <Card elevation={1}>
        <strong style={{ fontSize: 14, color: 'var(--text-primary)' }}>Pipeline de Conversão e Teoria Musical</strong>
        <div className="pipeline-steps" style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
          {CONVERSION_PIPELINE_STEPS.map((s) => (
            <span
              key={s.stage}
              className="pipeline-step"
              style={{
                padding: '6px 12px',
                borderRadius: 'var(--radius-md)',
                fontSize: 12,
                background: currentStage === s.stage ? 'var(--accent-primary)' : 'var(--surface-elevated)',
                color: currentStage === s.stage ? '#ffffff' : 'var(--text-secondary)',
                fontWeight: currentStage === s.stage ? 600 : 500,
                border: currentStage === s.stage ? '1px solid var(--accent-primary)' : '1px solid var(--border-subtle)',
              }}
            >
              {s.label}
            </span>
          ))}
          <span className="pipeline-step" style={{ padding: '6px 12px', borderRadius: 'var(--radius-md)', fontSize: 12 }}>
            Verificação da tablatura
          </span>
          <span className="pipeline-step" style={{ padding: '6px 12px', borderRadius: 'var(--radius-md)', fontSize: 12 }}>
            OnTabs Play
          </span>
        </div>
      </Card>

      {/* Mensagem de Erro Acionável */}
      {error && (
        <div
          role="alert"
          style={{
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            borderRadius: 'var(--radius-md)',
            padding: 14,
            marginTop: 18,
            color: 'var(--accent-coral)',
            fontSize: 13,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <span>⚠️</span>
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
