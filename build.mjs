// Each output works on its own. The standalone game includes the downloadable
// host, which serves a compressed copy of the game without another download.
import esbuild from 'esbuild';
import fs from 'node:fs';
import { gzipSync } from 'node:zlib';

const options = { bundle: true, minify: true, write: false, legalComments: 'none', target: 'es2022' };

async function bundle(entry, settings) {
  const result = await esbuild.build({ ...options, entryPoints: [entry], ...settings });
  return result.outputFiles[0].text;
}

function gameScript(lan, download = '') {
  return bundle('src/main.js', {
    format: 'esm',
    loader: { '.webp': 'dataurl', '.mp3': 'dataurl' },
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
  const render = js => template.replace('/*JS*/', () =>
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
  const standalone = render(await gameScript(false, host));

  fs.mkdirSync('dist', { recursive: true });
  for (const [file, contents] of [['dist/long-light.cjs', host], ['dist/index.html', standalone]]) {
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
