import { build } from 'esbuild';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const read = (path) => readFile(path, 'utf8');
await mkdir('dist', { recursive: true });
const tests = (await readdir('test')).filter((f) => f.endsWith('.test.ts'));
const loader = { '.wasm': 'binary' };
await build({
  entryPoints: ['cli/plan.ts', ...tests.map((f) => 'test/' + f)],
  platform: 'node',
  format: 'esm',
  target: 'node22',
  bundle: true,
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
  entryNames: '[name]',
  packages: 'external',
  loader,
});
if (!process.argv.includes('--engine-only')) {
  const compile = async (entry, define = {}) =>
    (
      await build({
        entryPoints: [entry],
        platform: 'browser',
        target: 'es2022',
        format: 'iife',
        bundle: true,
        jsx: 'automatic',
        write: false,
        define: { 'process.env.NODE_ENV': '"production"', ...define },
        minify: true,
        legalComments: 'none',
        charset: 'utf8',
        loader,
      })
    ).outputFiles[0].text;
  const worker = await compile('src/worker.ts');
  const script = await compile('src/app.tsx', { CITY_WORKER: JSON.stringify(worker) });
  const style = (
    await build({
      entryPoints: ['src/style.css'],
      minify: true,
      bundle: true,
      write: false,
      loader: { '.woff2': 'dataurl' },
      charset: 'utf8',
    })
  ).outputFiles[0].text;
  const deps = ['react', 'react-dom', 'scheduler', 'lucide-react', '@fontsource-variable/dm-sans'];
  const notices = await Promise.all(
    deps.map(async (name) => name + '\n' + (await read(resolve('node_modules', name, 'LICENSE')))),
  );
  const legal = (await read('LICENSE')) + '\n\n' + notices.join('\n\n');
  const html = (await read('index.html'))
    .replace('/* CSS */', () => style)
    .replace('/* APP */', () => script.replace(/<\/script/gi, '<\\/script'))
    .replace('<!-- LICENSE -->', () => legal.replaceAll('&', '&amp;').replaceAll('<', '&lt;'));
  await writeFile('dist/index.html', html);
  console.log('CoolParcel → dist/index.html · ' + (Buffer.byteLength(html) / 1024).toFixed() + ' KiB');
}
