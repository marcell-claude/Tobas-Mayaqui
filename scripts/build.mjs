// Genera la carpeta public/ lista para publicar en GitHub Pages.
import { build } from 'esbuild';
import { rmSync, mkdirSync, readFileSync, writeFileSync, cpSync, readdirSync, statSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const OUT = 'public';
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

await build({
  entryPoints: { app: 'src/main.js' },
  bundle: true, format: 'esm', splitting: true, minify: true, target: ['es2020'],
  outdir: OUT, chunkNames: 'partes/[name]-[hash]', legalComments: 'none', logLevel: 'warning'
});
cpSync('src/ui/estilos.css', join(OUT, 'app.css'));
for (const f of ['logo.jpg', 'icono-192.png', 'icono-512.png', 'icono-maskable.png', 'apple-touch-icon.png', 'manifest.webmanifest']) {
  cpSync(join('static', f), join(OUT, f));
}

function listar(dir, base = '') {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f), r = base ? base + '/' + f : f;
    return statSync(p).isDirectory() ? listar(p, r) : [r];
  });
}
const hash = createHash('sha256');
for (const f of listar(OUT).sort()) hash.update(f).update(readFileSync(join(OUT, f)));
hash.update(readFileSync('src/ui/plantilla.html')).update(readFileSync('static/sw.js'));
const version = hash.digest('hex').slice(0, 10);

// El código y los estilos llevan la versión en el nombre: así un teléfono con la app instalada
// (y el service worker de la versión anterior) no puede servir una copia vieja con la página nueva.
renameSync(join(OUT, 'app.js'), join(OUT, 'app-' + version + '.js'));
renameSync(join(OUT, 'app.css'), join(OUT, 'app-' + version + '.css'));
writeFileSync(join(OUT, 'index.html'), readFileSync('src/ui/plantilla.html', 'utf8').replaceAll('__VERSION__', version));
const archivos = ['./', ...listar(OUT).filter((f) => f !== 'index.html' && f !== 'sw.js' && f !== '.nojekyll' && (!f.startsWith('partes/') || f.startsWith('partes/chunk-')))];
writeFileSync(join(OUT, 'sw.js'), readFileSync('static/sw.js', 'utf8').replace('__VERSION__', version).replace('__ARCHIVOS__', JSON.stringify(archivos)));
writeFileSync(join(OUT, '.nojekyll'), '');
console.log('Listo: public/ versión ' + version + ' (' + listar(OUT).length + ' archivos)');
