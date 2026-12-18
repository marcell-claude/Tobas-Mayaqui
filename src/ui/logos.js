// Achica la imagen elegida para el logo de un bloque, sin recortarla, para guardarla dentro del
// documento del bloque. Prueba primero PNG (mantiene la transparencia) y, si pesa demasiado,
// JPEG con fondo blanco.
import { LOGO_MAX } from '../bloques.js';

export function achicarLogo(file, lado = 192) {
  return new Promise((resolver, rechazar) => {
    if (!file || !/^image\//.test(file.type || '')) { rechazar(new Error('no-es-imagen')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const c = document.createElement('canvas');
      c.width = c.height = lado;
      const x = c.getContext('2d');
      const s = Math.min(lado / img.width, lado / img.height), w = img.width * s, h = img.height * s;
      x.drawImage(img, (lado - w) / 2, (lado - h) / 2, w, h);
      let d = c.toDataURL('image/png');
      if (d.length > LOGO_MAX) {
        const c2 = document.createElement('canvas');
        c2.width = c2.height = lado;
        const x2 = c2.getContext('2d');
        x2.fillStyle = '#fff';
        x2.fillRect(0, 0, lado, lado);
        x2.drawImage(c, 0, 0);
        d = c2.toDataURL('image/jpeg', 0.85);
      }
      if (d.length > LOGO_MAX) rechazar(new Error('muy-grande')); else resolver(d);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rechazar(new Error('no-es-imagen')); };
    img.src = url;
  });
}
