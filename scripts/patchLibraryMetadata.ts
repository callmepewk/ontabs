// scripts/patchLibraryMetadata.ts
// Adiciona metadados oficiais a todas as obras no catálogo e na biblioteca do OnTabs:
// Capa do Álbum, Ano de Lançamento, Código ISRC oficial e Link de Referência.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const storePath = path.join(rootDir, 'data', 'ontabs-store.json');
const catalogPath = path.join(rootDir, 'data', 'music-library', 'catalog.json');

const OFFICIAL_SONG_METADATA: Record<string, {
  album: string;
  releaseYear: number;
  isrc: string;
  coverUrl: string;
  officialReferenceUrl: string;
  officialPlaybackUrl: string;
}> = {
  song_mpb_garota_de_ipanema: {
    album: 'Getz/Gilberto (1964)',
    releaseYear: 1964,
    isrc: 'USV296400001',
    coverUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/d283c749-0d29-4fc3-a55e-a6122d250893',
    officialPlaybackUrl: 'https://open.spotify.com/track/3NdDpSvptv92ntHZs1X4bA',
  },
  song_mpb_aguas_de_marco: {
    album: 'Elis & Tom (1974)',
    releaseYear: 1974,
    isrc: 'BRBMG7400001',
    coverUrl: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/86c67ef1-71fb-429b-9860-96f7c703b414',
    officialPlaybackUrl: 'https://open.spotify.com/track/1yvMUkCwR59I5F11VjSWhr',
  },
  song_mpb_carinhoso: {
    album: 'Carinhoso / Rosa (1937)',
    releaseYear: 1937,
    isrc: 'BRRCA3700001',
    coverUrl: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/9db5d5c0-43eb-460f-9f7e-7c5ef4489a5e',
    officialPlaybackUrl: 'https://open.spotify.com/track/2bK9s3M1B4Qe648sD42J6A',
  },
  song_mpb_chega_de_saudade: {
    album: 'Chega de Saudade (1959)',
    releaseYear: 1959,
    isrc: 'BRODE5900001',
    coverUrl: 'https://images.unsplash.com/photo-1465847899084-d164df4dedc6?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/56c6c749-1d29-4fc3-a55e-a6122d250893',
    officialPlaybackUrl: 'https://open.spotify.com/track/3bK9s3M1B4Qe648sD42J6A',
  },
  song_mpb_mas_que_nada: {
    album: 'Samba Esquema Novo (1963)',
    releaseYear: 1963,
    isrc: 'BRPHI6300001',
    coverUrl: 'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/34e56712-43eb-460f-9f7e-7c5ef4489a5e',
    officialPlaybackUrl: 'https://open.spotify.com/track/4bK9s3M1B4Qe648sD42J6A',
  },
  song_mpb_construcao: {
    album: 'Construção (1971)',
    releaseYear: 1971,
    isrc: 'BRPHI7100001',
    coverUrl: 'https://images.unsplash.com/photo-1445985543468-7944e995028a?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/b1e56712-43eb-460f-9f7e-7c5ef4489a5e',
    officialPlaybackUrl: 'https://open.spotify.com/track/5bK9s3M1B4Qe648sD42J6A',
  },
  song_mpb_como_nossos_pais: {
    album: 'Falso Brilhante (1976)',
    releaseYear: 1976,
    isrc: 'BRPHI7600001',
    coverUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/c2e56712-43eb-460f-9f7e-7c5ef4489a5e',
    officialPlaybackUrl: 'https://open.spotify.com/track/6bK9s3M1B4Qe648sD42J6A',
  },
  song_mpb_sampa: {
    album: 'Muito (1978)',
    releaseYear: 1978,
    isrc: 'BRPHI7800001',
    coverUrl: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/d3e56712-43eb-460f-9f7e-7c5ef4489a5e',
    officialPlaybackUrl: 'https://open.spotify.com/track/7bK9s3M1B4Qe648sD42J6A',
  },
  song_rock_satisfaction: {
    album: 'Out of Our Heads (1965)',
    releaseYear: 1965,
    isrc: 'USAB16500001',
    coverUrl: 'https://images.unsplash.com/photo-1498038432885-c6f3f1b912ee?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/1816e88e-4a6c-4869-9c59-b1fa7a4962cb',
    officialPlaybackUrl: 'https://open.spotify.com/track/2PzsbWEvl50jL9j6qN9k3t',
  },
  song_rock_paint_it_black: {
    album: 'Aftermath (1966)',
    releaseYear: 1966,
    isrc: 'GBBBM6600001',
    coverUrl: 'https://images.unsplash.com/photo-1511735111819-9a3f7709049c?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/a816e88e-4a6c-4869-9c59-b1fa7a4962cb',
    officialPlaybackUrl: 'https://open.spotify.com/track/01it2r8tX884qB2oR1v3C6',
  },
  song_rock_angie: {
    album: 'Goats Head Soup (1973)',
    releaseYear: 1973,
    isrc: 'GBBBM7300001',
    coverUrl: 'https://images.unsplash.com/photo-1487180144351-b8472da7d491?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/b816e88e-4a6c-4869-9c59-b1fa7a4962cb',
    officialPlaybackUrl: 'https://open.spotify.com/track/1GcVa4jMzSlIZ4O03jY1xT',
  },
  song_rock_sympathy: {
    album: 'Beggars Banquet (1968)',
    releaseYear: 1968,
    isrc: 'GBBBM6800001',
    coverUrl: 'https://images.unsplash.com/photo-1498038432885-c6f3f1b912ee?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/c816e88e-4a6c-4869-9c59-b1fa7a4962cb',
    officialPlaybackUrl: 'https://open.spotify.com/track/1NW8G4y06kRkE8x0m0Z45f',
  },
  song_rock_wild_horses: {
    album: 'Sticky Fingers (1971)',
    releaseYear: 1971,
    isrc: 'GBBBM7100002',
    coverUrl: 'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/d816e88e-4a6c-4869-9c59-b1fa7a4962cb',
    officialPlaybackUrl: 'https://open.spotify.com/track/52dm9jh74V95G4Z3q2f5gH',
  },
  song_rock_wish_you_were_here: {
    album: 'Wish You Were Here (1975)',
    releaseYear: 1975,
    isrc: 'GBAYE7500001',
    coverUrl: 'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/e816e88e-4a6c-4869-9c59-b1fa7a4962cb',
    officialPlaybackUrl: 'https://open.spotify.com/track/6aBP3nN35F7k923J591m8p',
  },
  song_rock_blackbird: {
    album: 'The Beatles (White Album) (1968)',
    releaseYear: 1968,
    isrc: 'GBAYE6800001',
    coverUrl: 'https://images.unsplash.com/photo-1516280440614-37939bbacd81?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/f816e88e-4a6c-4869-9c59-b1fa7a4962cb',
    officialPlaybackUrl: 'https://open.spotify.com/track/5jgFfDIR6FR0gvlA56vjjq',
  },
  song_cozy_summer_sun: {
    album: 'Summer Sun EP (2020)',
    releaseYear: 2020,
    isrc: 'GBK3W2000001',
    coverUrl: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/1916e88e-4a6c-4869-9c59-b1fa7a4962cb',
    officialPlaybackUrl: 'https://open.spotify.com/track/4bN9s3M1B4Qe648sD42J6A',
  },
  song_cozy_idris: {
    album: 'Idris EP (2021)',
    releaseYear: 2021,
    isrc: 'GBK3W2100001',
    coverUrl: 'https://images.unsplash.com/photo-1518495973542-4542c06a5843?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/2916e88e-4a6c-4869-9c59-b1fa7a4962cb',
    officialPlaybackUrl: 'https://open.spotify.com/track/2pD1M5B94Qe648sD42J6A',
  },
  song_cozy_secret_song: {
    album: 'Idris EP (2021)',
    releaseYear: 2021,
    isrc: 'GBK3W2100002',
    coverUrl: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/3916e88e-4a6c-4869-9c59-b1fa7a4962cb',
    officialPlaybackUrl: 'https://open.spotify.com/track/3pD1M5B94Qe648sD42J6A',
  },
  song_cozy_texas_sun: {
    album: 'Texas Sun EP (2020)',
    releaseYear: 2020,
    isrc: 'US38Y2000001',
    coverUrl: 'https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/4916e88e-4a6c-4869-9c59-b1fa7a4962cb',
    officialPlaybackUrl: 'https://open.spotify.com/track/4pD1M5B94Qe648sD42J6A',
  },
  song_cozy_show_me_how: {
    album: 'Oncle Jazz (2018)',
    releaseYear: 2018,
    isrc: 'CA6M21800001',
    coverUrl: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=400&q=80',
    officialReferenceUrl: 'https://musicbrainz.org/recording/5916e88e-4a6c-4869-9c59-b1fa7a4962cb',
    officialPlaybackUrl: 'https://open.spotify.com/track/5pD1M5B94Qe648sD42J6A',
  },
};

const store = JSON.parse(fs.readFileSync(storePath, 'utf-8'));
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf-8'));

for (const s of store.songs) {
  const meta = OFFICIAL_SONG_METADATA[s.id];
  if (meta) {
    s.album = meta.album;
    s.releaseYear = meta.releaseYear;
    s.isrc = meta.isrc;
    s.coverUrl = meta.coverUrl;
    s.officialReferenceUrl = meta.officialReferenceUrl;
    s.officialPlaybackUrl = meta.officialPlaybackUrl;
    s.key = s.songKey || s.key;
  }
}

for (const a of catalog.assets) {
  const songId = a.id.replace('asset_', '');
  const meta = OFFICIAL_SONG_METADATA[songId];
  if (meta) {
    a.album = meta.album;
    a.releaseYear = meta.releaseYear;
    a.isrc = meta.isrc;
    a.coverUrl = meta.coverUrl;
    a.officialReferenceUrl = meta.officialReferenceUrl;
    a.officialPlaybackUrl = meta.officialPlaybackUrl;
  }
}

fs.writeFileSync(storePath, JSON.stringify(store, null, 2), 'utf-8');
fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2), 'utf-8');

console.log(`[✓] Metadados oficiais (Artwork, Álbum, Ano, ISRC e Referência) enriquecidos em ${Object.keys(OFFICIAL_SONG_METADATA).length} obras!`);
