const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { mkdirSync, readFileSync, watch, writeFileSync } = require('node:fs');
const autoprefixer = require('autoprefixer');
const { transform } = require('esbuild');
const postcss = require('postcss');
const sass = require('sass');

const outputDirectory = 'source/assets/build';
const production = process.argv.includes('--production');

async function buildAssets() {
  const [css, js] = await Promise.all([
    postcss([autoprefixer()]).process(
      sass.compile('source/_assets/sass/app.sass', {
        style: production ? 'compressed' : 'expanded',
      }).css,
      { from: undefined },
    ),
    transform(readFileSync('source/_assets/js/main.js', 'utf8'), {
      format: 'iife',
      target: 'es2017',
      minify: production,
    }),
  ]);

  mkdirSync(`${outputDirectory}/css`, { recursive: true });
  mkdirSync(`${outputDirectory}/js`, { recursive: true });

  const manifest = {};
  for (const [file, contents] of [['/js/main.js', js.code], ['/css/main.css', css.css]]) {
    writeFileSync(outputDirectory + file, contents);
    const version = createHash('md5').update(contents).digest('hex');
    manifest[file] = `${file}?id=${version}`;
  }
  writeFileSync(`${outputDirectory}/mix-manifest.json`, JSON.stringify(manifest, null, 4) + '\n');
}

if (process.argv.includes('--watch')) {
  let timer;
  let currentBuild = Promise.resolve();
  const rebuild = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      currentBuild = currentBuild.then(async () => {
        await buildAssets();
        const result = spawnSync('php', ['vendor/bin/jigsaw', 'build', 'local'], { stdio: 'inherit' });
        if (result.error) throw result.error;
      }).catch(console.error);
    }, 100);
  };

  watch('source', { recursive: true }, (_event, file) => {
    if (!file || !/^assets[\\/]build(?:[\\/]|$)/.test(file)) rebuild();
  });
  for (const file of ['config.php', 'bootstrap.php']) watch(file, rebuild);
  rebuild();
} else {
  buildAssets().catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
