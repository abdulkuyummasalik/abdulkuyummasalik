'use strict';

const https = require('https');
const fs    = require('fs');
const path  = require('path');

const USERNAME = 'abdulkuyummasalik';
const ASSETS   = path.resolve(__dirname, '..', 'assets');

const LANG_COLORS = {
  JavaScript: '#f7df1e',
  PHP:        '#4f5d95',
  Blade:      '#ff2d20',
  TypeScript: '#3178c6',
  Dart:       '#0175c2',
  Go:         '#00add8',
  'C++':      '#00599c',
  CSS:        '#563d7c',
  HTML:       '#e34c26',
  Python:     '#3776ab',
};

function get(url) {
  return new Promise((resolve, reject) => {
    const token = process.env.GITHUB_TOKEN;
    const headers = { 'User-Agent': 'readme-stats/1.0' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    https.get(url, { headers }, res => {
      let body = '';
      res.on('data', c => (body += c));
      res.on('end', () => {
        if (res.statusCode !== 200)
          return reject(new Error(`HTTP ${res.statusCode} from ${url}`));
        try { resolve(JSON.parse(body)); }
        catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

async function fetchAllRepos() {
  const all = [];
  for (let page = 1; ; page++) {
    const repos = await get(
      `https://api.github.com/users/${USERNAME}/repos?per_page=100&page=${page}&type=owner`
    );
    all.push(...repos);
    if (repos.length < 100) break;
  }
  // exclude the profile repo itself
  return all.filter(r => !r.fork && r.name !== USERNAME);
}

function buildSVG(profile, repos, theme) {
  const dark   = theme === 'dark';
  const BG     = dark ? '#0f172a' : '#ffffff';
  const TEXT   = dark ? '#f1f5f9' : '#0f172a';
  const MUTED  = dark ? '#94a3b8' : '#64748b';
  const DIM    = dark ? '#475569' : '#94a3b8';
  const BORDER = dark ? '#1e293b' : '#e2e8f0';
  const FOOTER = dark ? '#334155' : '#cbd5e1';
  const ACCENT = '#10b981';
  const W = 500, H = 160;

  // Count repos per primary language
  const counts = {};
  for (const r of repos) {
    if (r.language) counts[r.language] = (counts[r.language] || 0) + 1;
  }
  const total = Object.values(counts).reduce((s, n) => s + n, 0) || 1;

  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const top6   = sorted.slice(0, 6);

  // Remaining go into "Other"
  const otherCount = sorted.slice(6).reduce((s, [, n]) => s + n, 0);
  if (otherCount > 0) top6.push(['Other', otherCount]);

  // Build bar sections (450px wide)
  const BAR_X = 24, BAR_Y = 84, BAR_W = 450;
  let bx = BAR_X;
  const sections = top6.map(([lang, cnt]) => {
    const pct = cnt / total;
    const w   = Math.max(2, Math.round(pct * BAR_W));
    const color = LANG_COLORS[lang] || (dark ? '#334155' : '#cbd5e1');
    const s = { lang, pct, w, x: bx, color };
    bx += w;
    return s;
  });

  const barRects = sections.map(s =>
    `  <rect x="${s.x}" y="${BAR_Y}" width="${s.w}" height="8" fill="${s.color}" rx="1"/>`
  ).join('\n');

  // Legend: 3 per row
  const legend = sections.map((s, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const lx = 24 + col * 160, ly = 104 + row * 20;
    const label = `${s.lang}  ${(s.pct * 100).toFixed(1)}%`;
    return [
      `  <rect x="${lx}" y="${ly}" width="10" height="10" fill="${s.color}" rx="1"/>`,
      `  <text x="${lx + 15}" y="${ly + 9}" font-family="'Courier New',Courier,monospace" font-size="11" fill="${MUTED}">${label}</text>`,
    ].join('\n');
  }).join('\n');

  const ownRepos  = repos.length;
  const followers = profile.followers || 0;
  const now       = new Date().toISOString().slice(0, 10);

  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Language distribution for ${USERNAME}">
  <title>Language Distribution — ${USERNAME}</title>
  <rect width="${W}" height="${H}" fill="${BG}" rx="6"/>
  <rect x="0" y="0" width="4" height="${H}" fill="${ACCENT}" rx="2"/>
  <text x="24" y="28" font-family="'Courier New',Courier,monospace" font-size="13" font-weight="700" fill="${TEXT}">Language Distribution</text>
  <text x="24" y="50" font-family="'Courier New',Courier,monospace" font-size="11" fill="${MUTED}">${ownRepos} repos · ${followers} followers</text>
  <line x1="24" y1="62" x2="476" y2="62" stroke="${BORDER}" stroke-width="1"/>
  <text x="24" y="78" font-family="'Courier New',Courier,monospace" font-size="10" fill="${DIM}">by repository count</text>
${barRects}
${legend}
  <text x="24" y="152" font-family="'Courier New',Courier,monospace" font-size="9" fill="${FOOTER}">auto-updated daily · updated ${now}</text>
</svg>`;
}

async function main() {
  const [profile, repos] = await Promise.all([
    get(`https://api.github.com/users/${USERNAME}`),
    fetchAllRepos(),
  ]);

  if (!repos.length) {
    console.log('No repos returned; preserving existing SVGs.');
    return;
  }

  const dark  = buildSVG(profile, repos, 'dark');
  const light = buildSVG(profile, repos, 'light');

  if (!fs.existsSync(ASSETS)) fs.mkdirSync(ASSETS, { recursive: true });

  let changed = false;
  for (const [name, content] of [['stats-dark.svg', dark], ['stats-light.svg', light]]) {
    const p        = path.join(ASSETS, name);
    const existing = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
    if (existing !== content) {
      fs.writeFileSync(p, content, 'utf8');
      changed = true;
      console.log('Updated', name);
    }
  }
  if (!changed) console.log('No changes.');
}

main().catch(err => {
  // Print error but exit 0 to preserve existing SVGs on transient API failures
  console.error('Stats generation failed:', err.message);
  process.exit(0);
});
