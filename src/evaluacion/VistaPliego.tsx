/**
 * Dibuja un pliego maquetado con sus fotos reencuadradas y capas de ayuda.
 */
import { memo } from 'react';
import type { DisenoPliego, Formato } from '@/motor';
import type { FotoApp, Superposiciones } from './estado';

interface Props {
  diseno: DisenoPliego;
  formato: Formato;
  fotos: Map<string, FotoApp>;
  superposiciones?: Partial<Superposiciones>;
  calidad?: 'miniatura' | 'vista';
}

const pct = (v: number, total: number) => `${(v / total) * 100}%`;

export const VistaPliego = memo(function VistaPliego({ diseno, formato, fotos, superposiciones = {}, calidad = 'miniatura' }: Props) {
  const W = formato.anchoPagina * 2;
  const H = formato.alto;
  const avisosCara = new Set(diseno.avisos.filter((a) => a.tipo.startsWith('cara')).map((a) => a.fotoId));
  return (
    <div className="pliego" style={{ aspectRatio: `${W} / ${H}` }}>
      {diseno.huecos.map((h) => {
        const f = fotos.get(h.fotoId);
        const r = h.rectSangre;
        const e = h.encuadre;
        const src = calidad === 'vista' ? (f?.vista ?? f?.miniatura) : (f?.miniatura ?? f?.vista);
        return (
          <div key={h.id + h.fotoId} className="hueco" style={{ left: pct(r.x, W), top: pct(r.y, H), width: pct(r.w, W), height: pct(r.h, H) }}>
            {src && (
              <img
                src={src}
                alt={f?.nombre ?? ''}
                loading="lazy"
                decoding="async"
                draggable={false}
                style={{
                  width: `${100 / e.w}%`,
                  height: `${100 / e.h}%`,
                  left: `${(-e.x / e.w) * 100}%`,
                  top: `${(-e.y / e.h) * 100}%`,
                }}
              />
            )}
          </div>
        );
      })}
      <div className="lomo" />
      {superposiciones.pliegue && (
        <div className="capa zona-pliegue" style={{ left: pct(formato.anchoPagina - formato.zonaPliegue, W), width: pct(formato.zonaPliegue * 2, W) }} />
      )}
      {superposiciones.seguridad &&
        [0, 1].map((p) => (
          <div
            key={p}
            className="capa seguridad"
            style={{
              left: pct(p * formato.anchoPagina + formato.zonaSegura, W),
              top: pct(formato.zonaSegura, H),
              width: pct(formato.anchoPagina - 2 * formato.zonaSegura, W),
              height: pct(H - 2 * formato.zonaSegura, H),
            }}
          />
        ))}
      {superposiciones.caras &&
        diseno.huecos.flatMap((h) => {
          const f = fotos.get(h.fotoId);
          const caras = f?.analisis?.caras ?? [];
          const e = h.encuadre;
          const r = h.rectSangre;
          return caras
            .filter((c) => c.confianza >= 0.6)
            .map((c, i) => {
              const x = r.x + ((c.x - e.x) / e.w) * r.w;
              const y = r.y + ((c.y - e.y) / e.h) * r.h;
              const w = (c.w / e.w) * r.w;
              const hh = (c.h / e.h) * r.h;
              return (
                <div
                  key={`${h.id}-c${i}`}
                  className={`capa cara ${avisosCara.has(h.fotoId) ? 'mal' : ''}`}
                  style={{ left: pct(x, W), top: pct(y, H), width: pct(w, W), height: pct(hh, H) }}
                />
              );
            });
        })}
      {superposiciones.recorte &&
        diseno.huecos
          .filter((h) => 1 - h.encuadre.w * h.encuadre.h > 0.02)
          .map((h) => (
            <div key={`${h.id}-r`} className="capa recorte" style={{ left: `calc(${pct(h.rect.x, W)} + 6px)`, top: `calc(${pct(h.rect.y, H)} + 6px)` }}>
              −{Math.round((1 - h.encuadre.w * h.encuadre.h) * 100)} %
            </div>
          ))}
    </div>
  );
});
