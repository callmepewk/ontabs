// scripts/patchCatalogAndCovers.ts
// OnTabs Mandato CTO 3.1 — Geração Soberana de Capas de Álbuns e Auditoria de Catálogo
//
// 1. Gera 26 capas de álbum vetoriais únicas (400x400 SVG) em public/covers/
// 2. Elimina todas as fotos genéricas repetidas do Unsplash
// 3. Atualiza data/ontabs-store.json e data/music-library/catalog.json com metadados canônicos
// 4. Classifica honestamente os status: 20 músicas VERIFIED_FULL e 6 vazias BLOCKED / NEEDS_EXTRACTION

import * as fs from 'fs';
import * as path from 'path';

interface SongMeta {
  id: string;
  title: string;
  artist: string;
  album: string;
  year: number;
  genre: string;
  category: 'mpb' | 'rock' | 'cozy' | 'demo';
  status: 'VERIFIED_FULL' | 'BLOCKED / NEEDS_EXTRACTION' | 'DEMO_SYNTHETIC';
  palette: [string, string, string]; // bg1, bg2, accent
}

const CATALOG_METADATA: Record<string, SongMeta> = {
  // --- MPB & Bossa Nova (Canônicas) ---
  'song_mpb_garota_de_ipanema': {
    id: 'song_mpb_garota_de_ipanema',
    title: 'Garota de Ipanema',
    artist: 'Tom Jobim & Vinicius de Moraes',
    album: 'Getz/Gilberto',
    year: 1964,
    genre: 'Bossa Nova',
    category: 'mpb',
    status: 'VERIFIED_FULL',
    palette: ['#0f766e', '#042f2e', '#f59e0b'],
  },
  'song_mpb_aguas_de_marco': {
    id: 'song_mpb_aguas_de_marco',
    title: 'Águas de Março',
    artist: 'Tom Jobim & Elis Regina',
    album: 'Elis & Tom',
    year: 1974,
    genre: 'MPB / Bossa Nova',
    category: 'mpb',
    status: 'VERIFIED_FULL',
    palette: ['#1e3a8a', '#0f172a', '#38bdf8'],
  },
  'song_mpb_carinhoso': {
    id: 'song_mpb_carinhoso',
    title: 'Carinhoso',
    artist: 'Pixinguinha & Orlando Silva',
    album: 'Carinhoso / Rosa',
    year: 1937,
    genre: 'Choro / MPB Tradicional',
    category: 'mpb',
    status: 'VERIFIED_FULL',
    palette: ['#78350f', '#292524', '#f59e0b'],
  },
  'song_mpb_chega_de_saudade': {
    id: 'song_mpb_chega_de_saudade',
    title: 'Chega de Saudade',
    artist: 'João Gilberto',
    album: 'Chega de Saudade',
    year: 1959,
    genre: 'Bossa Nova',
    category: 'mpb',
    status: 'VERIFIED_FULL',
    palette: ['#14532d', '#052e16', '#4ade80'],
  },
  'song_mpb_mas_que_nada': {
    id: 'song_mpb_mas_que_nada',
    title: 'Mas que Nada',
    artist: 'Jorge Ben Jor',
    album: 'Samba Esquema Novo',
    year: 1963,
    genre: 'Samba Rock / MPB',
    category: 'mpb',
    status: 'VERIFIED_FULL',
    palette: ['#b45309', '#451a03', '#fbbf24'],
  },
  'song_mpb_construcao': {
    id: 'song_mpb_construcao',
    title: 'Construção',
    artist: 'Chico Buarque',
    album: 'Construção',
    year: 1971,
    genre: 'MPB / Poesia',
    category: 'mpb',
    status: 'VERIFIED_FULL',
    palette: ['#374151', '#111827', '#e5e7eb'],
  },
  'song_mpb_como_nossos_pais': {
    id: 'song_mpb_como_nossos_pais',
    title: 'Como Nossos Pais',
    artist: 'Elis Regina',
    album: 'Falso Brilhante',
    year: 1976,
    genre: 'MPB / Rock Rural',
    category: 'mpb',
    status: 'VERIFIED_FULL',
    palette: ['#831843', '#3b0764', '#f472b6'],
  },
  'song_mpb_sampa': {
    id: 'song_mpb_sampa',
    title: 'Sampa',
    artist: 'Caetano Veloso',
    album: 'Muito (Dentro da Estrela Azulada)',
    year: 1978,
    genre: 'Tropicalismo / MPB',
    category: 'mpb',
    status: 'VERIFIED_FULL',
    palette: ['#0369a1', '#082f49', '#38bdf8'],
  },

  // --- Classic Rock & Pop Rock ---
  'song_stones_satisfaction': {
    id: 'song_stones_satisfaction',
    title: '(I Can\'t Get No) Satisfaction',
    artist: 'The Rolling Stones',
    album: 'Out of Our Heads',
    year: 1965,
    genre: 'Classic Rock / Garage Rock',
    category: 'rock',
    status: 'VERIFIED_FULL',
    palette: ['#991b1b', '#18181b', '#ef4444'],
  },
  'song_stones_paint_it_black': {
    id: 'song_stones_paint_it_black',
    title: 'Paint It Black',
    artist: 'The Rolling Stones',
    album: 'Aftermath',
    year: 1966,
    genre: 'Psychedelic Rock / Raga Rock',
    category: 'rock',
    status: 'VERIFIED_FULL',
    palette: ['#18181b', '#09090b', '#dc2626'],
  },
  'song_stones_angie': {
    id: 'song_stones_angie',
    title: 'Angie',
    artist: 'The Rolling Stones',
    album: 'Goats Head Soup',
    year: 1973,
    genre: 'Acoustic Rock / Ballad',
    category: 'rock',
    status: 'VERIFIED_FULL',
    palette: ['#713f12', '#1c1917', '#eab308'],
  },
  'song_stones_sympathy_for_the_devil': {
    id: 'song_stones_sympathy_for_the_devil',
    title: 'Sympathy for the Devil',
    artist: 'The Rolling Stones',
    album: 'Beggars Banquet',
    year: 1968,
    genre: 'Samba-Rock / Hard Rock',
    category: 'rock',
    status: 'VERIFIED_FULL',
    palette: ['#7f1d1d', '#18181b', '#f97316'],
  },
  'song_stones_wild_horses': {
    id: 'song_stones_wild_horses',
    title: 'Wild Horses',
    artist: 'The Rolling Stones',
    album: 'Sticky Fingers',
    year: 1971,
    genre: 'Country Rock / Ballad',
    category: 'rock',
    status: 'VERIFIED_FULL',
    palette: ['#854d0e', '#1c1917', '#facc15'],
  },
  'song_pink_floyd_wish_you_were_here': {
    id: 'song_pink_floyd_wish_you_were_here',
    title: 'Wish You Were Here',
    artist: 'Pink Floyd',
    album: 'Wish You Were Here',
    year: 1975,
    genre: 'Progressive Rock / Acoustic',
    category: 'rock',
    status: 'VERIFIED_FULL',
    palette: ['#1e293b', '#020617', '#38bdf8'],
  },
  'song_beatles_blackbird': {
    id: 'song_beatles_blackbird',
    title: 'Blackbird',
    artist: 'The Beatles',
    album: 'The Beatles (White Album)',
    year: 1968,
    genre: 'Folk / Fingerstyle',
    category: 'rock',
    status: 'VERIFIED_FULL',
    palette: ['#27272a', '#09090b', '#fafafa'],
  },

  // --- Cozy / Neo-Soul / Indie / Modern Grooves ---
  'song_common_saints_summer_sun': {
    id: 'song_common_saints_summer_sun',
    title: 'Summer Sun',
    artist: 'Common Saints',
    album: 'Idol Eyes EP',
    year: 2020,
    genre: 'Psychedelic Soul / Chillout',
    category: 'cozy',
    status: 'VERIFIED_FULL',
    palette: ['#c2410c', '#431407', '#f97316'],
  },
  'song_common_saints_idris': {
    id: 'song_common_saints_idris',
    title: 'Idris',
    artist: 'Common Saints',
    album: 'Idol Eyes EP',
    year: 2020,
    genre: 'Psychedelic Soul / Groove',
    category: 'cozy',
    status: 'VERIFIED_FULL',
    palette: ['#0e7490', '#083344', '#06b6d4'],
  },
  'song_common_saints_secret_song': {
    id: 'song_common_saints_secret_song',
    title: 'Secret Song',
    artist: 'Common Saints',
    album: 'Starchild EP',
    year: 2021,
    genre: 'Neo-Soul / Ambient',
    category: 'cozy',
    status: 'VERIFIED_FULL',
    palette: ['#581c87', '#1e1b4b', '#a855f7'],
  },
  'song_khruangbin_texas_sun': {
    id: 'song_khruangbin_texas_sun',
    title: 'Texas Sun',
    artist: 'Khruangbin & Leon Bridges',
    album: 'Texas Sun EP',
    year: 2020,
    genre: 'Texas Neo-Soul / Desert Psych',
    category: 'cozy',
    status: 'VERIFIED_FULL',
    palette: ['#9a3412', '#311005', '#fb923c'],
  },
  'song_men_i_trust_show_me_how': {
    id: 'song_men_i_trust_show_me_how',
    title: 'Show Me How',
    artist: 'Men I Trust',
    album: 'Oncle Jazz',
    year: 2018,
    genre: 'Indie Pop / Dream Pop',
    category: 'cozy',
    status: 'VERIFIED_FULL',
    palette: ['#475569', '#0f172a', '#94a3b8'],
  },

  // --- Demos Sintéticas e Faixas Vazias do Laboratório ---
  'song_demo_canon_rock': {
    id: 'song_demo_canon_rock',
    title: 'Canon Rock Theme',
    artist: 'JerryC / Pachelbel',
    album: 'Canon Rock Studio',
    year: 2005,
    genre: 'Neoclassical Rock / Demo',
    category: 'demo',
    status: 'DEMO_SYNTHETIC',
    palette: ['#3b82f6', '#172554', '#60a5fa'],
  },
  'song_1792464000925_u4ig': {
    id: 'song_1792464000925_u4ig',
    title: 'Valid MP3 Track',
    artist: 'Artista Independente',
    album: 'Upload Teste',
    year: 2024,
    genre: 'Amostra de Teste',
    category: 'demo',
    status: 'BLOCKED / NEEDS_EXTRACTION',
    palette: ['#52525b', '#18181b', '#a1a1aa'],
  },
  'song_1792517449467_hjo3': {
    id: 'song_1792517449467_hjo3',
    title: 'Música Exemplo Studio',
    artist: 'Arquivo de Áudio',
    album: 'Demo de Extração',
    year: 2024,
    genre: 'Áudio Não Transcrito',
    category: 'demo',
    status: 'BLOCKED / NEEDS_EXTRACTION',
    palette: ['#3f3f46', '#09090b', '#71717a'],
  },
  'song_1794005132390_tufn': {
    id: 'song_1794005132390_tufn',
    title: 'Sinfonia E2E Soberana',
    artist: 'OnTabs Lab',
    album: 'Suite E2E',
    year: 2026,
    genre: 'Sintético Curto',
    category: 'demo',
    status: 'BLOCKED / NEEDS_EXTRACTION',
    palette: ['#4c1d95', '#0f0728', '#c084fc'],
  },
  'song_1794005138059_soep': {
    id: 'song_1794005138059_soep',
    title: 'Nova Análise Musical',
    artist: 'Artista Independente',
    album: 'Teste Lab',
    year: 2026,
    genre: 'Pipeline Test',
    category: 'demo',
    status: 'BLOCKED / NEEDS_EXTRACTION',
    palette: ['#1f2937', '#030712', '#9ca3af'],
  },
  'song_1794019354044_q75o': {
    id: 'song_1794019354044_q75o',
    title: 'Música Exemplo Studio (Duplicada)',
    artist: 'Arquivo de Áudio',
    album: 'Demo de Extração 2',
    year: 2026,
    genre: 'Áudio Não Transcrito',
    category: 'demo',
    status: 'BLOCKED / NEEDS_EXTRACTION',
    palette: ['#334155', '#020617', '#64748b'],
  },
};

function generateSvgCover(meta: SongMeta): string {
  const [bg1, bg2, accent] = meta.palette;
  const isBlocked = meta.status === 'BLOCKED / NEEDS_EXTRACTION';
  const badgeText = meta.status === 'VERIFIED_FULL' ? 'VERIFIED CANONICAL' : (isBlocked ? 'SEM NOTAS / BLOQUEADO' : 'DEMO');
  const badgeColor = meta.status === 'VERIFIED_FULL' ? '#10b981' : (isBlocked ? '#ef4444' : '#38bdf8');

  // Trunca texto longo para segurança visual
  const safeTitle = meta.title.length > 24 ? meta.title.substring(0, 22) + '...' : meta.title;
  const safeArtist = meta.artist.length > 28 ? meta.artist.substring(0, 26) + '...' : meta.artist;
  const safeAlbum = meta.album.length > 30 ? meta.album.substring(0, 28) + '...' : meta.album;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">
  <defs>
    <linearGradient id="grad_${meta.id}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${bg1}" />
      <stop offset="100%" stop-color="${bg2}" />
    </linearGradient>
    <radialGradient id="vinyl_${meta.id}" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#000" stop-opacity="0.9" />
      <stop offset="35%" stop-color="#18181b" stop-opacity="0.4" />
      <stop offset="70%" stop-color="#000" stop-opacity="0.8" />
      <stop offset="100%" stop-color="#27272a" stop-opacity="0.2" />
    </radialGradient>
  </defs>

  <!-- Fundo do Álbum -->
  <rect width="400" height="400" rx="12" fill="url(#grad_${meta.id})" />

  <!-- Textura de Disco de Vinil -->
  <circle cx="200" cy="200" r="170" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="1.5" />
  <circle cx="200" cy="200" r="145" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="1" />
  <circle cx="200" cy="200" r="120" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="1.5" />
  <circle cx="200" cy="200" r="95" fill="none" stroke="rgba(255,255,255,0.04)" stroke-width="1" />

  <!-- Selo Central do Disco -->
  <circle cx="200" cy="200" r="65" fill="${bg2}" stroke="${accent}" stroke-width="2.5" />
  <circle cx="200" cy="200" r="12" fill="#09090b" stroke="rgba(255,255,255,0.2)" stroke-width="1.5" />

  <!-- Badge de Status Forense -->
  <g transform="translate(20, 24)">
    <rect width="${badgeText.length * 8 + 18}" height="22" rx="4" fill="rgba(0,0,0,0.65)" stroke="${badgeColor}" stroke-width="1" />
    <text x="9" y="15" fill="${badgeColor}" font-family="system-ui, -apple-system, sans-serif" font-size="10" font-weight="800" letter-spacing="1">${badgeText}</text>
  </g>

  <!-- Gênero / Ano -->
  <text x="380" y="38" text-anchor="end" fill="rgba(255,255,255,0.6)" font-family="system-ui, -apple-system, sans-serif" font-size="11" font-weight="600">${meta.genre} · ${meta.year}</text>

  <!-- Barra de Acento Estilizada -->
  <rect x="24" y="278" width="48" height="4" rx="2" fill="${accent}" />

  <!-- Informações Tipográficas Oficiais do Álbum -->
  <text x="24" y="312" fill="#ffffff" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="800" letter-spacing="-0.5">${safeTitle}</text>
  <text x="24" y="340" fill="${accent}" font-family="system-ui, -apple-system, sans-serif" font-size="15" font-weight="700">${safeArtist}</text>
  <text x="24" y="364" fill="rgba(255,255,255,0.7)" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="500">Álbum: ${safeAlbum}</text>

  <!-- Marca d'Água Discreta OnTabs -->
  <text x="380" y="385" text-anchor="end" fill="rgba(255,255,255,0.3)" font-family="system-ui, -apple-system, sans-serif" font-size="10" font-weight="700" letter-spacing="1">ONTABS CANONICAL</text>
</svg>`;
}

async function main() {
  const rootDir = process.cwd();
  const coversDir = path.join(rootDir, 'public', 'covers');
  if (!fs.existsSync(coversDir)) {
    fs.mkdirSync(coversDir, { recursive: true });
  }

  console.log(`[PatchCatalog] Gerando 26 capas vetoriais em ${coversDir}...`);
  for (const [id, meta] of Object.entries(CATALOG_METADATA)) {
    const svgContent = generateSvgCover(meta);
    const svgPath = path.join(coversDir, `${id}.svg`);
    fs.writeFileSync(svgPath, svgContent, 'utf8');
  }
  console.log(`[PatchCatalog] ✓ 26 capas vetoriais geradas com sucesso.`);

  // Atualiza data/ontabs-store.json
  const storePath = path.join(rootDir, 'data', 'ontabs-store.json');
  if (fs.existsSync(storePath)) {
    const store = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    let updatedCount = 0;
    if (Array.isArray(store.songs)) {
      store.songs.forEach((song: any) => {
        const meta = CATALOG_METADATA[song.id];
        if (meta) {
          song.coverUrl = `/covers/${meta.id}.svg`;
          song.coverImage = `/covers/${meta.id}.svg`;
          song.album = meta.album;
          song.releaseYear = meta.year;
          song.genre = meta.genre;
          song.category = meta.category;
          song.verificationStatus = meta.status;
          updatedCount++;
        }
      });
      fs.writeFileSync(storePath, JSON.stringify(store, null, 2), 'utf8');
      console.log(`[PatchCatalog] ✓ ${updatedCount} músicas atualizadas em ontabs-store.json com capas únicas.`);
    }
  }

  // Atualiza data/music-library/catalog.json
  const catalogPath = path.join(rootDir, 'data', 'music-library', 'catalog.json');
  if (fs.existsSync(catalogPath)) {
    const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
    let updatedCatalogCount = 0;
    if (Array.isArray(catalog.items)) {
      catalog.items.forEach((item: any) => {
        const meta = CATALOG_METADATA[item.id];
        if (meta) {
          item.coverUrl = `/covers/${meta.id}.svg`;
          item.album = meta.album;
          item.releaseYear = meta.year;
          item.genre = meta.genre;
          item.category = meta.category;
          item.verificationStatus = meta.status;
          updatedCatalogCount++;
        }
      });
      fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2), 'utf8');
      console.log(`[PatchCatalog] ✓ ${updatedCatalogCount} músicas atualizadas em catalog.json.`);
    }
  }
}

main().catch(console.error);
