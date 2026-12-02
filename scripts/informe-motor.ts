/**
 * Informe del motor con álbumes sintéticos: tiempos, métricas y una página HTML
 * con todos los pliegos dibujados en SVG (para revisar el aspecto de los diseños).
 *
 * Uso: npm run informe-motor -- [salida.html]
 */
import { writeFileSync } from 'node:fs';
import { FORMATO_PRUEBA, estiloBase, maquetarAlbum } from '../src/motor';
import { sesionSintetica } from '../src/motor/pruebas/fixtures';
import type { Formato, FotoMotor, NombreEstilo, ResultadoAlbum } from '../src/motor';

const salida = process.argv[2] ?? 'informe-motor.html';

function svgPliego(r: ResultadoAlbum['pliegos'][number], fotos: Map<string, FotoMotor>, f: Formato): string {
  const W = f.anchoPagina * 2;
  const H = f.alto;
  const s = f.sangrado;
  let out = `<svg viewBox="${-s} ${-s} ${W + 2 * s} ${H + 2 * s}" xmlns="http://www.w3.org/2000/svg">`;
  out += `<rect x="0" y="0" width="${W}" height="${H}" fill="#fbf8f3"/>`;
  for (const h of r.diseno.huecos) {
    const foto = fotos.get(h.fotoId)!;
    const rs = h.rectSangre;
    const tono = 180 + ((foto.color?.b ?? 0) | 0);
    out += `<rect x="${rs.x}" y="${rs.y}" width="${rs.w}" height="${rs.h}" fill="hsl(${tono},14%,${foto.bn ? 55 : 68}%)"/>`;
    for (const c of foto.caras) {
      const e = h.encuadre;
      const x = rs.x + ((c.x - e.x) / e.w) * rs.w;
      const y = rs.y + ((c.y - e.y) / e.h) * rs.h;
      const w = (c.w / e.w) * rs.w;
      const hh = (c.h / e.h) * rs.h;
      out += `<ellipse cx="${x + w / 2}" cy="${y + hh / 2}" rx="${w / 2}" ry="${hh / 2}" fill="#e9c7a8" stroke="#7a4a2a" stroke-width="0.6"/>`;
    }
    if (h.rol === 'protagonista') out += `<circle cx="${h.rect.x + 6}" cy="${h.rect.y + 6}" r="2.5" fill="#B89576"/>`;
  }
  out += `<line x1="${W / 2}" y1="0" x2="${W / 2}" y2="${H}" stroke="#0003" stroke-dasharray="3 3"/>`;
  out += `<rect x="0" y="0" width="${W}" height="${H}" fill="none" stroke="#0002"/>`;
  return out + '</svg>';
}

const casos: { nombre: string; n: number; pliegos: number; estilo: NombreEstilo; formato: Formato }[] = [
  { nombre: 'Sesión 150 fotos · 40 pliegos · clásico', n: 150, pliegos: 40, estilo: 'clasico', formato: FORMATO_PRUEBA },
  { nombre: 'Sesión 300 fotos · 40 pliegos · sangre', n: 300, pliegos: 40, estilo: 'sangre', formato: FORMATO_PRUEBA },
  { nombre: 'Sesión 90 fotos · 30 pliegos · aire', n: 90, pliegos: 30, estilo: 'aire', formato: FORMATO_PRUEBA },
  {
    nombre: 'Apaisado 30×20 · 120 fotos · 30 pliegos',
    n: 120,
    pliegos: 30,
    estilo: 'clasico',
    formato: { anchoPagina: 300, alto: 200, sangrado: 3, zonaSegura: 8, zonaPliegue: 10 },
  },
];

let html = `<!doctype html><meta charset="utf-8"><title>Informe del motor</title>
<style>body{font:14px system-ui;background:#efe8de;margin:24px;color:#2a241f}h2{margin-top:40px}
.g{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}.p{background:#fff;padding:6px;border-radius:6px;box-shadow:0 1px 3px #0002}
.p small{display:block;color:#8a7a6a;font-size:11px;margin-top:4px}svg{display:block;width:100%}</style>`;
for (const c of casos) {
  const fotos = sesionSintetica({ n: c.n, semilla: c.n });
  const t = performance.now();
  const r = maquetarAlbum({ fotos, formato: c.formato, estilo: estiloBase(c.estilo, c.formato), pliegos: c.pliegos });
  const ms = performance.now() - t;
  const m = r.metricas;
  const familias = new Map<string, number>();
  r.pliegos.forEach((p) => familias.set(p.diseno.familia, (familias.get(p.diseno.familia) ?? 0) + 1));
  console.log(
    `${c.nombre}: ${ms.toFixed(0)} ms · media ${m.puntuacionMedia.toFixed(3)} · recorte ${(m.recorteMedio * 100).toFixed(1)} % · caras en riesgo ${m.carasEnRiesgo} · repeticiones ${m.repeticionesFamilia}`,
  );
  const mapa = new Map(fotos.map((f) => [f.id, f]));
  html += `<h2>${c.nombre}</h2><p>${ms.toFixed(0)} ms · puntuación media ${m.puntuacionMedia.toFixed(3)} · recorte medio ${(m.recorteMedio * 100).toFixed(1)} % · caras en riesgo ${m.carasEnRiesgo} · familias: ${[...familias].map(([k, v]) => `${k} ${v}`).join(', ')}</p><div class="g">`;
  r.pliegos.forEach((p, i) => {
    html += `<div class="p">${svgPliego(p, mapa, c.formato)}<small>${i + 1} · ${p.diseno.familia} · ${p.diseno.total.toFixed(3)} · ${p.fotos.length} fotos</small></div>`;
  });
  html += '</div>';
}
writeFileSync(salida, html);
console.log(`Informe: ${salida}`);
