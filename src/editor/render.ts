/**
 * Renderiza un pliego a JPEG en el navegador (vistas de revisión comprimidas).
 * Usa las vistas locales de 1800 px; los originales nunca salen del ordenador.
 */
import type { Formato } from '@/motor';
import type { Medios } from './estado';
import type { PliegoDoc } from './modelo';

const cacheImagenes = new Map<string, Promise<ImageBitmap>>();

function cargar(url: string): Promise<ImageBitmap> {
  let p = cacheImagenes.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => r.blob())
      .then((b) => createImageBitmap(b));
    cacheImagenes.set(url, p);
  }
  return p;
}

function envolver(ctx: CanvasRenderingContext2D, texto: string, ancho: number): string[] {
  const lineas: string[] = [];
  for (const parrafo of texto.split('\n')) {
    let actual = '';
    for (const palabra of parrafo.split(' ')) {
      const prueba = actual ? `${actual} ${palabra}` : palabra;
      if (ctx.measureText(prueba).width > ancho && actual) {
        lineas.push(actual);
        actual = palabra;
      } else actual = prueba;
    }
    lineas.push(actual);
  }
  return lineas;
}

export async function renderizarPliego(pliego: PliegoDoc, formato: Formato, medios: Record<string, Medios>, anchoPx = 2400): Promise<Blob> {
  const W = formato.anchoPagina * 2;
  const H = formato.alto;
  const s = anchoPx / W;
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.round(W * s);
  lienzo.height = Math.round(H * s);
  const ctx = lienzo.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = pliego.fondo || '#ffffff';
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  await document.fonts.ready;
  for (const e of pliego.elementos) {
    ctx.save();
    const cx = (e.x + e.w / 2) * s;
    const cy = (e.y + e.h / 2) * s;
    ctx.translate(cx, cy);
    if (e.giro) ctx.rotate((e.giro * Math.PI) / 180);
    const x = (-e.w / 2) * s;
    const y = (-e.h / 2) * s;
    if (e.tipo === 'foto') {
      ctx.beginPath();
      ctx.rect(x, y, e.w * s, e.h * s);
      ctx.clip();
      const url = e.fotoId ? (medios[e.fotoId]?.vista ?? medios[e.fotoId]?.mini) : undefined;
      if (url) {
        const img = await cargar(url);
        const en = e.encuadre;
        ctx.drawImage(img, en.x * img.width, en.y * img.height, en.w * img.width, en.h * img.height, x, y, e.w * s, e.h * s);
      } else {
        ctx.fillStyle = '#efe7dc';
        ctx.fillRect(x, y, e.w * s, e.h * s);
      }
      if (e.borde > 0) {
        ctx.strokeStyle = e.colorBorde;
        ctx.lineWidth = e.borde * s * 2;
        ctx.strokeRect(x, y, e.w * s, e.h * s);
      }
    } else {
      const px = e.tamano * 0.3528 * s;
      ctx.font = `${e.cursiva ? 'italic ' : ''}${px}px ${e.fuente === 'serif' ? '"Fraunces Variable", Georgia, serif' : '"Instrument Sans Variable", system-ui, sans-serif'}`;
      ctx.fillStyle = e.color;
      ctx.textBaseline = 'middle';
      ctx.textAlign = e.alinear;
      const lineas = envolver(ctx, e.texto, e.w * s);
      const alto = px * 1.25;
      const tx = e.alinear === 'left' ? x : e.alinear === 'right' ? x + e.w * s : 0;
      lineas.forEach((l, k) => ctx.fillText(l, tx, (k - (lineas.length - 1) / 2) * alto));
    }
    ctx.restore();
  }
  return new Promise((ok, ko) => lienzo.toBlob((b) => (b ? ok(b) : ko(new Error('No se pudo generar la imagen'))), 'image/jpeg', 0.84));
}
