import { readFile, writeFile, mkdir, rm, copyFile, lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { root } from './dev.mjs';
const [major, minor, patch] = process.versions.node.split('.').map(Number);
if (major !== 24 || minor < 22 || (minor === 22 && patch < 3)) {
  throw Error('Build with up-to-date Node 24 LTS (minimum 24.22.3).');
}
const source = path.join(root, 'public'),
  dist = path.join(root, 'dist');
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const assets = [
  'app.js',
  'codec.js',
  'contact-card.js',
  'dct-codec.js',
  'favicon.svg',
  'fonts/jetbrains-mono-LICENSE.txt',
  'fonts/jetbrains-mono-latin.woff2',
  'fonts/outfit-LICENSE.txt',
  'fonts/outfit-latin.woff2',
  'image-codec.js',
  'index.html',
  'lsb-codec.js',
  'mini/card.png',
  'paper-message.js',
  'qr-reader.js',
  'style.css',
  'vendor/jsQR-LICENSE.txt',
  'vendor/jsQR.js',
  'vendor/noto-emoji-LICENSE.txt',
  'vendor/qrcode-LICENSE.txt',
  'vendor/qrcode.js',
];
// Read by the build and inlined; not published as separate files.
const inlined = ['mini/mini.css', 'mini/mini.js'];
for (const name of [...assets, ...inlined]) {
  const file = path.join(source, name);
  if (!(await lstat(file)).isFile() || (await realpath(file)) !== file) {
    throw Error('Build assets must be regular files without symlinks: ' + name);
  }
}
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
for (const name of assets) {
  const destination = path.join(dist, name);
  await mkdir(path.dirname(destination), { recursive: true });
  await copyFile(path.join(source, name), destination);
}
for (const name of ['LICENSE', 'THIRD_PARTY_NOTICES.md'])
  await copyFile(path.join(root, name), path.join(dist, name));
await writeFile(path.join(dist, '.nojekyll'), '');
let html = await readFile(path.join(source, 'index.html'), 'utf8');
html = html.replaceAll('__APP_VERSION__', pkg.version);
await writeFile(path.join(dist, 'index.html'), html);
const compiled = await build({
  entryPoints: [path.join(source, 'app.js')],
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  minify: true,
  legalComments: 'inline',
  metafile: true,
});
for (const input of Object.keys(compiled.metafile.inputs)) {
  if (!assets.includes(path.relative(source, path.resolve(input)).split(path.sep).join('/')))
    throw Error('Unlisted bundle input: ' + input);
}
const vendors = await Promise.all(
  ['qrcode.js', 'jsQR.js'].map((name) => readFile(path.join(source, 'vendor', name), 'utf8')),
);
const script = [...vendors, compiled.outputFiles[0].text]
  .join('\n;\n')
  .replace(/<\/script/gi, '<\\/script');
let css = await readFile(path.join(source, 'style.css'), 'utf8');
for (const name of ['outfit-latin.woff2', 'jetbrains-mono-latin.woff2']) {
  const data = (await readFile(path.join(source, 'fonts', name))).toString('base64');
  css = css.replaceAll('./fonts/' + name, 'data:font/woff2;base64,' + data);
}
const hash = (text) => createHash('sha256').update(text).digest('base64');
const policyFor = (script, css) =>
  `default-src 'none'; script-src 'sha256-${hash(script)}'; style-src 'sha256-${hash(css)}'; img-src data: blob:; font-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`;
const mark = (await readFile(path.join(source, 'favicon.svg'))).toString('base64');
let offline = html
  .replace(
    /<meta http-equiv="Content-Security-Policy"[^>]*>/,
    `<meta http-equiv="Content-Security-Policy" content="${policyFor(script, css)}">`,
  )
  .replace(/<link rel="stylesheet" href="style.css">/, `<style>${css}</style>`)
  .replace(
    /<script src="vendor\/qrcode.js" defer><\/script>\s*<script src="vendor\/jsQR.js" defer><\/script>\s*<script src="app.js" type="module"><\/script>/,
    () => `<script>${script}</script>`,
  )
  .replaceAll('="favicon.svg"', `="data:image/svg+xml;base64,${mark}"`)
  .replace('href="./"', 'href="#"')
  .replace(/<a[^>]+id="offline-download"[^>]*>[^<]*<\/a>/, '');
// Execute the bundle after the DOM exists, preserving the external defer/module ordering.
const bundledTag = `<script>${script}</script>`;
offline = offline.replace(bundledTag, '').replace('</body>', () => bundledTag + '\n</body>');
const license = (
  await Promise.all(
    [
      'LICENSE',
      'THIRD_PARTY_NOTICES.md',
      'public/vendor/qrcode-LICENSE.txt',
      'public/vendor/jsQR-LICENSE.txt',
      'public/vendor/noto-emoji-LICENSE.txt',
      'public/fonts/outfit-LICENSE.txt',
      'public/fonts/jetbrains-mono-LICENSE.txt',
    ].map((name) => readFile(path.join(root, name), 'utf8')),
  )
).join('\n\n');
offline = offline.replace(
  '</body>',
  `<!-- Third-party notices: ${license.replaceAll('--', '—')} -->\n</body>`,
);
await writeFile(path.join(dist, 'packrat-offline.html'), offline);
// Static module loaded only by an explicit offline-download click.
await writeFile(
  path.join(dist, 'offline-download.js'),
  'export const offlineHtml=' + JSON.stringify(offline) + ';\n',
);

// The X player card: this same standalone app with a compact layout.
const miniUrl = 'https://packrat.ing/mini/';
const miniCss = css + (await readFile(path.join(source, 'mini/mini.css'), 'utf8')),
  miniScript =
    script + '\n;(()=>{' + (await readFile(path.join(source, 'mini/mini.js'), 'utf8')) + '})();\n';
let player = offline;
function swap(from, to) {
  if (player.split(from).length !== 2) throw Error('Mini build: expected one match for ' + from);
  player = player.replace(from, () => to);
}
swap(policyFor(script, css), policyFor(miniScript, miniCss));
swap(`<style>${css}</style>`, `<style>${miniCss}</style>`);
swap(bundledTag, `<script>${miniScript}</script>`);
swap('<html lang="en">', '<html lang="en" class="mini">');
swap('class="wordmark" href="#"', 'class="wordmark" href="/" target="_blank" rel="noopener"');
swap(
  '<button id="clear-session" type="button">',
  '<a id="mini-full-app" href="/" target="_blank" rel="noopener">Full app ↗</a><button id="clear-session" type="button">',
);
swap(
  '<button id="try-decode" type="button">Decode this image</button></div>',
  '<button id="try-decode" type="button">Decode this image</button></div><p id="mini-save-help" class="hint" hidden>If nothing downloads, right-click or press and hold the picture to save it, or use the full app.</p>',
);
const notes = player.indexOf('<section id="privacy-notes"'),
  end = player.indexOf('</footer>');
if (notes < 0 || end < notes) throw Error('Mini build: footer not found');
player =
  player.slice(0, notes) +
  `<footer>Runs on your device; images, contacts and passwords are never uploaded. Beta <span id="app-version">${pkg.version}</span>, <strong>not independently audited</strong>. <a href="/#privacy-notes" target="_blank" rel="noopener">Privacy &amp; limits</a></footer>` +
  player.slice(end + '</footer>'.length);
await writeFile(path.join(dist, 'mini/player.html'), player);
const cardText = 'Hide a Ratspeak contact or message in a picture, or decode one. Runs in your browser.';
swap(
  '<title>Packrat</title>',
  `<title>Packrat</title>
  <meta name="twitter:card" content="player">
  <meta name="twitter:site" content="@ChazSchmidt">
  <meta name="twitter:title" content="Packrat">
  <meta name="twitter:description" content="${cardText}">
  <meta name="twitter:player" content="${miniUrl}player.html">
  <meta name="twitter:player:width" content="800">
  <meta name="twitter:player:height" content="450">
  <meta name="twitter:image" content="${miniUrl}card.png">
  <meta property="og:title" content="Packrat">
  <meta property="og:description" content="${cardText}">
  <meta property="og:url" content="${miniUrl}">
  <meta property="og:image" content="${miniUrl}card.png">`,
);
await writeFile(path.join(dist, 'mini/index.html'), player);
console.log(`Built dist/, a self-contained offline HTML file and the mini player (${pkg.version}).`);
