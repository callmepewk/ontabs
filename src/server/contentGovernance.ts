// src/server/contentGovernance.ts
// Política de publicação de conteúdo (Diretiva 005 §4).
//
// Regras determinísticas sobre os registros de catalog.json + rights-governance.json.
// Não é parecer jurídico: classifica o que tem base documental para publicação e coloca
// o resto em quarentena, preservando os dados e registrando a decisão humana pendente.

import fs from 'node:fs';
import path from 'node:path';

export type PublicationStatus =
  | 'PUBLIC'
  | 'PUBLIC_WITH_ATTRIBUTION'
  | 'QUARANTINED_RIGHTS_UNVERIFIED'
  | 'RESTRICTED_PENDING_DECISION'
  | 'INTERNAL_ONLY'
  | 'METADATA_ONLY'
  | 'BLOCKED';

export interface PublicationPolicy {
  status: PublicationStatus;
  publiclyListable: boolean;
  reason: string;
  openDecision?: string;
  attribution?: string;
}

interface Governance {
  policy: {
    recognizedGrantLicenses: string[];
    nonCommercialLicenses: string[];
    notALicenseGrant: string[];
    internalOnlyLicenses: string[];
    metadataOnlyLicenses: string[];
  };
  authorDeathYears: Record<string, number>;
  compositionAuthors: Record<string, string[]>;
  tabProvenance: Record<string, { kind: string; verification: string; evidence: string }>;
  systemSongsWithoutCatalogRecord: Record<string, string>;
  humanDecisions: { assetId: string; decision: 'PUBLISH' | 'KEEP_QUARANTINED' | 'PRIVATE_USE_ONLY'; decidedBy: string; decidedAt: string; basis: string }[];
}

interface CatalogAsset {
  id: string;
  licenseId?: string;
  publicationStatus?: string;
  isPublicDomain?: boolean;
  isRevoked?: boolean;
  attribution?: string;
}

let cache: { gov: Governance; assets: Map<string, CatalogAsset>; mtime: number } | null = null;

function load(baseDir = process.cwd()) {
  const govPath = path.resolve(baseDir, 'data', 'music-library', 'rights-governance.json');
  const catPath = path.resolve(baseDir, 'data', 'music-library', 'catalog.json');
  const mtime = (fs.existsSync(govPath) ? fs.statSync(govPath).mtimeMs : 0) + (fs.existsSync(catPath) ? fs.statSync(catPath).mtimeMs : 0);
  if (cache && cache.mtime === mtime) return cache;
  const gov: Governance = fs.existsSync(govPath)
    ? JSON.parse(fs.readFileSync(govPath, 'utf-8'))
    : { policy: { recognizedGrantLicenses: [], nonCommercialLicenses: [], notALicenseGrant: [], internalOnlyLicenses: [], metadataOnlyLicenses: [] }, authorDeathYears: {}, compositionAuthors: {}, tabProvenance: {}, systemSongsWithoutCatalogRecord: {}, humanDecisions: [] };
  const assets = new Map<string, CatalogAsset>();
  if (fs.existsSync(catPath)) {
    for (const a of JSON.parse(fs.readFileSync(catPath, 'utf-8')).assets ?? []) assets.set(a.id, a);
  }
  cache = { gov, assets, mtime };
  return cache;
}

/** Ano a partir do qual a composição está em domínio público no Brasil (art. 41), ou null sem evidência. */
export function brPublicDomainYear(assetId: string, gov: Governance): number | null {
  const authors = gov.compositionAuthors[assetId];
  if (!authors || authors.length === 0) return null;
  let latest = -Infinity;
  for (const a of authors) {
    const d = gov.authorDeathYears[a];
    if (typeof d !== 'number') return null;
    latest = Math.max(latest, d);
  }
  return latest + 71;
}

export function evaluateAsset(asset: CatalogAsset, now = new Date(), gov = load().gov): PublicationPolicy {
  const decision = gov.humanDecisions.find((d) => d.assetId === asset.id);
  if (decision) {
    return decision.decision === 'PUBLISH'
      ? { status: 'PUBLIC', publiclyListable: true, reason: `Decisão humana registrada (${decision.decidedBy}, ${decision.decidedAt}): ${decision.basis}` }
      : { status: 'RESTRICTED_PENDING_DECISION', publiclyListable: false, reason: `Decisão humana: ${decision.decision}` };
  }
  if (asset.isRevoked || asset.publicationStatus === 'BLOCKED_PUBLICATION') {
    return { status: 'BLOCKED', publiclyListable: false, reason: 'Registro revogado ou bloqueado na origem.' };
  }
  if (asset.publicationStatus === 'INTERNAL_VALIDATION_ONLY') {
    return { status: 'INTERNAL_ONLY', publiclyListable: false, reason: 'Marcado na origem para validação interna.' };
  }
  const lic = asset.licenseId ?? '';
  const p = gov.policy;
  if (p.notALicenseGrant.includes(lic)) {
    return {
      status: 'QUARANTINED_RIGHTS_UNVERIFIED', publiclyListable: false,
      reason: `"${lic}" não é uma concessão de licença; sem licença documentada para composição, letra, gravação e tablatura.`,
      openDecision: 'HD-F1',
    };
  }
  if (p.internalOnlyLicenses.includes(lic)) return { status: 'INTERNAL_ONLY', publiclyListable: false, reason: `Licença ${lic} restrita a prática/uso interno.` };
  if (p.metadataOnlyLicenses.includes(lic)) return { status: 'METADATA_ONLY', publiclyListable: false, reason: `Licença ${lic} cobre só metadados (sem áudio nem tablatura).` };
  if (p.nonCommercialLicenses.includes(lic)) return { status: 'RESTRICTED_PENDING_DECISION', publiclyListable: false, reason: `Licença ${lic} proíbe uso comercial; depende da decisão sobre o modelo de negócio.`, openDecision: 'HD-NC' };
  if (p.recognizedGrantLicenses.includes(lic)) {
    return lic === 'CC0-1.0'
      ? { status: 'PUBLIC', publiclyListable: true, reason: 'CC0 1.0.' }
      : { status: 'PUBLIC_WITH_ATTRIBUTION', publiclyListable: true, reason: `${lic}: exige atribuição.`, attribution: asset.attribution };
  }
  if (lic === 'BR-PUBLIC-DOMAIN-LEI-9610' || asset.isPublicDomain) {
    const pdYear = brPublicDomainYear(asset.id, gov);
    if (pdYear === null) {
      return { status: 'QUARANTINED_RIGHTS_UNVERIFIED', publiclyListable: false, reason: 'Domínio público declarado sem anos de falecimento de todos os autores registrados.', openDecision: 'HD-F2' };
    }
    if (now.getFullYear() < pdYear) {
      return {
        status: 'QUARANTINED_RIGHTS_UNVERIFIED', publiclyListable: false,
        reason: `Declarado domínio público, mas pela regra do art. 41 da Lei 9.610 a composição só entra em domínio público em ${pdYear}.`,
        openDecision: 'HD-F2',
      };
    }
    return { status: 'PUBLIC', publiclyListable: true, reason: `Composição em domínio público no Brasil desde ${pdYear} (autores registrados em rights-governance.json).` };
  }
  return { status: 'QUARANTINED_RIGHTS_UNVERIFIED', publiclyListable: false, reason: `Licença "${lic || 'ausente'}" não reconhecida pela política.`, openDecision: 'HD-F1' };
}

/** Política de um registro do catálogo (assets) ou de uma música de sistema (songs). */
export function publicationPolicyFor(record: { id: string; userId?: string; licenseId?: string }): PublicationPolicy {
  const { gov, assets } = load();
  if ('licenseId' in record || record.id.startsWith('asset_')) return evaluateAsset(record as CatalogAsset, new Date(), gov);
  // Música de sistema: governada pelo asset correspondente (asset_<songId>)
  if (record.userId === 'system') {
    const asset = assets.get(`asset_${record.id}`);
    if (!asset) {
      return {
        status: 'QUARANTINED_RIGHTS_UNVERIFIED', publiclyListable: false,
        reason: gov.systemSongsWithoutCatalogRecord[record.id] ?? 'Música de sistema sem registro de direitos no catálogo.',
        openDecision: 'HD-F1',
      };
    }
    return evaluateAsset(asset, new Date(), gov);
  }
  // Conteúdo do próprio usuário: privado por padrão (upload não autoriza redistribuição pública)
  return { status: 'RESTRICTED_PENDING_DECISION', publiclyListable: false, reason: 'Conteúdo enviado por usuário: uso privado do dono; não é publicado.' };
}

export function isPubliclyListable(record: { id: string; userId?: string; licenseId?: string }): boolean {
  return publicationPolicyFor(record).publiclyListable;
}

/** Proveniência efetiva de uma tab de sistema e status de verificação honesto. */
export function effectiveTabProvenance(songId: string | undefined): { kind: string; verification: string; evidence?: string } {
  const { gov } = load();
  if (songId && gov.tabProvenance[songId]) return gov.tabProvenance[songId];
  return { kind: 'UNKNOWN', verification: 'UNVERIFIED', evidence: 'Sem registro de origem (transcrição, importação ou autoria) — HD-F3.' };
}

/** Para testes: força releitura. */
export function _resetGovernanceCache(): void {
  cache = null;
}
