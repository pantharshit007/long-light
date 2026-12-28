// The game is one page with its recordings beside it in dist/sound. It includes
// the downloadable host, a single file that serves a compressed copy of the game
// and carries the same recordings.
import esbuild from 'esbuild';
import fs from 'node:fs';
import { gzipSync } from 'node:zlib';
import { SOUNDS } from './src/sounds.js';
import { pack } from './server/pack.js';

const options = { bundle: true, minify: true, write: false, legalComments: 'none', target: 'es2022' };

// Vercel serves this script itself, so only its own builds ask for it: on GitHub
// Pages it would be missing, and the LAN host should not report anything.
const ANALYTICS = process.env.VERCEL ? `<script>window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };</script>
<script defer src="/_vercel/insights/script.js"></script>
` : '';

async function bundle(entry, settings) {
  const result = await esbuild.build({ ...options, entryPoints: [entry], ...settings });
  return result.outputFiles[0].text;
}

function gameScript(lan, download = '') {
  return bundle('src/main.js', {
    format: 'esm',
    loader: { '.webp': 'dataurl' },
    define: { __LAN_HOST__: String(lan), __HOST_DOWNLOAD__: JSON.stringify(download) },
  });
}

async function build() {
  const start = performance.now();
  const [lanScript, css] = await Promise.all([
    gameScript(true),
    bundle('src/style.css', { loader: { '.woff2': 'dataurl', '.webp': 'dataurl' } }),
  ]);
  const icon = (file, type) => `data:${type};base64,${fs.readFileSync(`src/art/${file}`).toString('base64')}`;
  const template = fs.readFileSync('src/index.html', 'utf8')
    .replace('/*VERSION*/', JSON.parse(fs.readFileSync('package.json', 'utf8')).version)
    .replaceAll('/*ICON.PNG*/', icon('icon.png', 'image/png'))
    .replace('/*ICON.SVG*/', icon('icon.svg', 'image/svg+xml'))
    .replace('/*CSS*/', () => css.trim());
  const render = (js, head = '') => template.replace('</head>', () => head + '</head>').replace('/*JS*/', () =>
    js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--').trim());

  const payload = gzipSync(render(lanScript), { level: 9 }).toString('base64');
  const host = await bundle('server/host.js', {
    platform: 'node',
    format: 'cjs',
    banner: { js: `const __GAME_HTML__ = require("node:zlib").gunzipSync(Buffer.from("${payload}", "base64")).toString();` },
    define: {
      'process.env.WS_NO_BUFFER_UTIL': 'true',
      'process.env.WS_NO_UTF_8_VALIDATE': 'true',
    },
  });
  const standalone = render(await gameScript(false, host), ANALYTICS);

  const sounds = Object.fromEntries(SOUNDS.map(name => [name, fs.readFileSync(`src/sound/${name}`)]));

  fs.mkdirSync('dist/sound', { recursive: true });
  for (const name of SOUNDS) fs.writeFileSync(`dist/sound/${name}`, sounds[name]);
  for (const [file, contents] of [['dist/long-light.cjs', Buffer.concat(pack(host, sounds).map(part => Buffer.from(part)))], ['dist/index.html', standalone]]) {
    fs.writeFileSync(file, contents);
    console.log(`${file} ${(Buffer.byteLength(contents) / 1024).toFixed(0)} KB`);
  }
  console.log(`Built in ${(performance.now() - start).toFixed(0)} ms`);
}

await build();
if (process.argv.includes('--watch')) {
  let timer;
  for (const dir of ['src', 'server']) {
    fs.watch(dir, () => {
      clearTimeout(timer);
      timer = setTimeout(() => build().catch(e => console.error(e.message)), 80);
    });
  }
}
