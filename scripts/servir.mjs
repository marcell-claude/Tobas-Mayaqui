// Servidor estático mínimo para probar public/ en este computador.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
export function servir(raiz = 'public', puerto = 5173) {
  const srv = createServer(async (req, res) => {
    let ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (ruta.endsWith('/')) ruta += 'index.html';
    const archivo = normalize(join(raiz, ruta));
    if (!archivo.startsWith(normalize(raiz))) { res.writeHead(403); res.end(); return; }
    try {
      const datos = await readFile(archivo);
      res.writeHead(200, { 'Content-Type': TIPOS[extname(archivo)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(datos);
    } catch (e) { res.writeHead(404); res.end('No encontrado'); }
  });
  return new Promise((r) => srv.listen(puerto, '127.0.0.1', () => r(srv)));
}
if (import.meta.url === 'file://' + process.argv[1]) servir(process.argv[2], Number(process.argv[3]) || 5173).then(() => console.log('Sirviendo en http://127.0.0.1:5173'));
