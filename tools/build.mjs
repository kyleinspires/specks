// Build: copies app/ to dist/, fills in the name and address from app/config.js,
// and writes the offline file list. Output is plain static files.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { join, relative, dirname, extname } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'app');
const out = join(root, 'dist');
const { CONFIG } = await import(pathToFileURL(join(src, 'config.js')).href + '?t=' + Date.now());

const TEXT = new Set(['.html', '.webmanifest', '.css', '.js', '.mjs', '.json', '.txt', '.svg']);
const STAMP = new Set(['.html', '.webmanifest']);

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
function stamp(text) {
  return text.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in CONFIG ? escapeHtml(CONFIG[k]) : m));
}

rmSync(out, { recursive: true, force: true });
const files = walk(src);
const hash = createHash('sha1');
const assets = ['./'];
for (const file of files) {
  const rel = relative(src, file).split('\\').join('/');
  const dest = join(out, rel);
  mkdirSync(dirname(dest), { recursive: true });
  const ext = extname(file);
  let data = readFileSync(file);
  if (STAMP.has(ext)) data = Buffer.from(stamp(data.toString('utf8')));
  if (rel === 'sw.js') continue; // written last
  writeFileSync(dest, data);
  hash.update(rel).update(data);
  // Big images only used by link previews and app installs are not saved for offline use.
  if (!/^img\/(og-image|icon-512|icon-maskable)/.test(rel)) assets.push('./' + rel);
}
const version = hash.digest('hex').slice(0, 12);
const sw = readFileSync(join(src, 'sw.js'), 'utf8')
  .replace('{{VERSION}}', version)
  .replace('{{ASSETS}}', JSON.stringify(assets, null, 0));
writeFileSync(join(out, 'sw.js'), sw);
writeFileSync(join(out, '.nojekyll'), '');
console.log(`Built ${assets.length} files into dist/ (version ${version})`);
