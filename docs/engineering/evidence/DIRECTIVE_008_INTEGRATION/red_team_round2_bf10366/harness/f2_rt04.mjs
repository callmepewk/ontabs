// Round 2: RT-04. (1) live server (Linux) responses for Windows-style variants; (2) path.win32 simulation of the
// exact filter copied from routes.ts@bf10366 (tryServeStatic) to see which requests can still reach a file read.
import fs from 'node:fs'; import path from 'node:path';
import { startServer, WORK } from './lib.mjs';
const map = fs.readdirSync(path.join(WORK, 'dist/assets')).find((f) => /^index-.*\.js\.map$/.test(f));
const js = map.replace(/\.map$/, '');
const short = 'INDEX-~1.MAP';
const variants = [`/assets/${map}`, `/assets/${map}.`, `/assets/${map}..`, `/assets/${map}::$DATA`, `/assets/${map}:$DATA`, `/assets/${map}%20`, `/assets/${map}.%20`, `/assets/${map}/`, `/assets/${map}%5C`, `/assets%5C${map}`, `/assets/${map.toUpperCase()}`, `/assets/${short}`, `/ASSETS~1/${map}`, `/assets/${map.replace('.map', '.MaP')}`, `/assets/${map}%00`, `/assets/${map}%2e`, `/assets/${map.replace('.map', '.ma%70')}`, `/assets./${map}`, `/assets/${map}_`, `/assets/${map}x`, `/assets/${js}`, '/library', '/'];
function filter(pathname) { // verbatim logic from routes.ts tryServeStatic (bf10366)
  const decodeURIComponentSafe = (v) => { try { return decodeURIComponent(v); } catch { return v; } };
  const segments = pathname.split('/').filter(Boolean);
  const unsafePath = /[^A-Za-z0-9._\-/]/.test(pathname) || segments.some((seg) => /[. ]$/.test(seg));
  if (/\.map(\b|$)/i.test(pathname) || (unsafePath && /\.map/i.test(decodeURIComponentSafe(pathname)))) return { blocked404: true };
  const p = path.win32;
  const normalized = p.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  const filePath = p.join('C:\\ontabs\\dist', normalized);
  const insideDist = !unsafePath && filePath.startsWith('C:\\ontabs\\dist\\');
  return { blocked404: false, reachesFileRead: insideDist, win32Path: insideDist ? filePath : null };
}
const S = await startServer({});
const out = [];
try {
  for (const v of variants) {
    const r = await fetch(S.base + v); const t = await r.text();
    const pathname = new URL('http://x' + v).pathname;
    out.push({ request: v, pathname, linuxStatus: r.status, linuxServedMap: t.includes('"mappings"'), linuxServedIndex: t.includes('<div id="root"'), win32: filter(pathname) });
  }
} finally { await S.stop(); }
const risky = out.filter((o) => !o.win32.blocked404 && o.win32.reachesFileRead && /map/i.test(o.win32.win32Path));
console.log(out.map((o) => `${o.request} -> linux ${o.linuxStatus}${o.linuxServedMap ? ' MAP!' : ''} | win32 ${o.win32.blocked404 ? '404' : o.win32.reachesFileRead ? 'READ ' + o.win32.win32Path : 'SPA fallback'}`).join('\n'));
console.log('requests that reach a Windows file read of a *map* path:', risky.length);
fs.writeFileSync('/home/claude/redteam_out_r2/raw/F2_rt04.json', JSON.stringify({ out, risky }, null, 2));
