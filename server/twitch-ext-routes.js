/**
 * Static Twitch panel extension files + guezio setup page.
 * Public: GET /twitch-ext/*
 * Guezio: GET /cloche/twitch-ext
 */
const fs = require('fs');
const path = require('path');
const { escapeHtml, FAVICON_LINK } = require('./nav');
const { featureGate } = require('../lib/site-access');

const EXT_DIR = path.join(__dirname, '../twitch-extension');
const ALLOWED = new Set([
  'panel.html',
  'config.html',
  'panel.js',
  'config.js',
  'panel.css',
  'icon.png',
  'icon-24.png',
  'icon-100.png',
  'icon-300.png',
  'logo-100x100.png',
  'taskbar-24x24.png',
  'discovery-300x200.png',
  'screenshot-1024x768.png',
  'guezio-twitch-panel.zip'
]);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.zip': 'application/zip'
};

const TWITCH_EXT_CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://extension-files.twitch.tv",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://guez.io https://render.worldofwarcraft.com",
  "connect-src 'self' https://guez.io",
  "frame-src 'self'",
  "font-src 'self'",
  "frame-ancestors 'self' https://supervisor.ext-twitch.tv https://extension-files.twitch.tv https://twitch.tv https://*.twitch.tv https://*.ext-twitch.tv"
].join('; ') + ';';

function setupPage() {
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  ${FAVICON_LINK}
  <title>Push extension Twitch · guez.io</title>
  <style>
    body { margin:0; background:#0a0a0a; color:#fafafa; font-family:Inter,system-ui,sans-serif; }
    a { color:#6ee7b7; }
    .page { max-width:44rem; margin:0 auto; padding:5rem 1.15rem 4rem; }
    .eyebrow { font-size:.68rem; font-weight:700; letter-spacing:.18em; text-transform:uppercase; color:#34d399; }
    h1 { font-size:1.8rem; letter-spacing:-.03em; }
    h2 { font-size:1.05rem; margin:1.6rem 0 .5rem; }
    p, li { color:#a1a1aa; line-height:1.55; }
    code, .box { font-family:ui-monospace,monospace; font-size:.82rem; }
    .box { display:block; background:#18181b; border:1px solid #3f3f46; padding:.7rem .8rem; color:#e4e4e7; overflow-wrap:anywhere; }
    ol { padding-left:1.2rem; }
  </style>
</head>
<body>
  <main class="page">
    <p class="eyebrow">Preview interne · guezio only</p>
    <h1>Envoyer le panel sur Twitch</h1>
    <p>Le perso n’est <strong>pas</strong> figé sur Dkavc. Le streamer renseigne jusqu’à <strong>3</strong> persos (principal + rerolls) dans la config. Sur le panel, un switch sous la carte bascule entre eux. Dkavc reste un exemple sur <a href="/cloche/twitch-promo">les maquettes</a>.</p>
    <p><a href="/twitch-ext/guezio-twitch-panel.zip">Télécharger le zip</a> · <a href="/twitch-ext/panel.html?players=Dkavc-Hyjal">Aperçu panel</a> · <a href="/cloche">Hub /cloche</a></p>
    <h2>Image Assets (PNG)</h2>
    <ul>
      <li><a href="/twitch-ext/logo-100x100.png">Logo 100×100</a></li>
      <li><a href="/twitch-ext/taskbar-24x24.png">Taskbar 24×24</a></li>
      <li><a href="/twitch-ext/discovery-300x200.png">Discovery 300×200</a></li>
      <li><a href="/twitch-ext/screenshot-1024x768.png">Screenshot 1024×768</a></li>
    </ul>

    <h2>1. Créer l’extension</h2>
    <ol>
      <li>2FA activé sur le compte Twitch.</li>
      <li>Ouvre <a href="https://dev.twitch.tv/console/extensions" target="_blank" rel="noopener">dev.twitch.tv/console/extensions</a>.</li>
      <li>Create Extension. Nom : <code>guez.io</code>. Type : <strong>Panel</strong>. Version : 0.0.1.</li>
    </ol>

    <h2>2. Asset Hosting</h2>
    <p>Testing Base URI (Local Test) :</p>
    <code class="box">https://guez.io/twitch-ext/</code>
    <p>Viewer Path : <code>panel.html</code><br>
    Config Path : <code>config.html</code><br>
    Panel Height : <code>300</code></p>
    <p>Ou upload le zip (fichiers à la racine, pas le dossier) puis passe en Hosted Test.</p>

    <h2>3. Capabilities</h2>
    <ul>
      <li>Configuration : streamer peut configurer (broadcaster / Extension Configuration Service).</li>
      <li>Allowlist fetch + liens : <code>https://guez.io</code></li>
    </ul>

    <h2>4. Installer sur ta chaîne</h2>
    <ol>
      <li>View on Twitch and Install.</li>
      <li>Dans la config : jusqu’à 3 Nom-Serveur (principal + rerolls).</li>
      <li>Activate → slot Panel.</li>
    </ol>
    <p>Tant que ce n’est pas en Review / Released, seuls les comptes de test voient l’extension.</p>
    <p>Confidentialité : <a href="/legal">guez.io/legal</a>. Support : <a href="/contact">/contact</a>.</p>
  </main>
</body>
</html>`;
}

function registerTwitchExtRoutes(app) {
  app.get('/twitch-ext/:file', (req, res) => {
    const file = String(req.params.file || '');
    if (!ALLOWED.has(file)) return res.status(404).end();
    const full = path.join(EXT_DIR, file);
    if (!full.startsWith(EXT_DIR) || !fs.existsSync(full)) return res.status(404).end();
    const ext = path.extname(file);
    res.setHeader('Content-Type', TYPES[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', TWITCH_EXT_CSP);
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (file.endsWith('.zip')) {
      res.setHeader('Content-Disposition', 'attachment; filename="guezio-twitch-panel.zip"');
    }
    res.sendFile(full);
  });

  app.get(['/twitch-ext', '/twitch-ext/'], (req, res) => {
    res.redirect(302, '/twitch-ext/panel.html');
  });

  const previewGate = [featureGate('internal_demos')];
  app.get(['/cloche/twitch-ext', '/cloche/twitch-ext/'], ...previewGate, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.type('html').send(setupPage());
  });
}

module.exports = { registerTwitchExtRoutes };
