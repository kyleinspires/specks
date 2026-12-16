// Publish: builds the site and pushes it to the gh-pages branch, which GitHub Pages serves.
// Usage: node tools/publish.mjs   (or: npm run publish)
import { execSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const run = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: 'inherit' });
const remote = execSync('git remote get-url origin', { cwd: root }).toString().trim();
const source = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim();

run('node tools/build.mjs');
run('git init -q -b gh-pages', dist);
run('git add -A', dist);
run(`git commit -q -m "Publish site from ${source}" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`, dist);
run(`git push -q -f "${remote}" gh-pages`, dist);
console.log('Published. GitHub Pages updates in a minute or two.');
