import esbuild from 'esbuild';
import { builtinModules } from 'node:module';

const watch = process.argv[2] === 'watch';
const context = await esbuild.context({
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'cjs',
  target: 'es2022',
  outfile: 'main.js',
  external: ['obsidian', 'electron', '@codemirror/*', '@lezer/*', ...builtinModules],
  sourcemap: watch ? 'inline' : false,
  loader: { '.webp': 'dataurl' },
  logLevel: 'info',
});
if (watch) await context.watch();
else {
  await context.rebuild();
  await context.dispose();
}
