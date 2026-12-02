/** Miniatura de un pliego del documento (para la tira, la vista general y las alternativas). */
import { memo } from 'react';
import type { Formato } from '@/motor';
import type { Medios } from './estado';
import type { ElemFoto, PliegoDoc } from './modelo';

const pct = (v: number, t: number) => `${(v / t) * 100}%`;

export const MiniPliego = memo(function MiniPliego({
  pliego,
  formato,
  medios,
  elementos,
}: {
  pliego?: PliegoDoc;
  formato: Formato;
  medios: Record<string, Medios>;
  elementos?: ElemFoto[];
}) {
  const W = formato.anchoPagina * 2;
  const H = formato.alto;
  const els = elementos ?? pliego?.elementos ?? [];
  return (
    <div className="mini-pliego" style={{ aspectRatio: `${W} / ${H}`, background: pliego?.fondo ?? '#fff' }}>
      {els.map((e) =>
        e.tipo === 'foto' ? (
          <div key={e.id} className="mp-hueco" style={{ left: pct(e.x, W), top: pct(e.y, H), width: pct(e.w, W), height: pct(e.h, H), transform: e.giro ? `rotate(${e.giro}deg)` : undefined }}>
            {e.fotoId && medios[e.fotoId]?.mini && (
              <img
                src={medios[e.fotoId]!.mini}
                alt=""
                loading="lazy"
                decoding="async"
                draggable={false}
                style={{
                  width: `${100 / e.encuadre.w}%`,
                  height: `${100 / e.encuadre.h}%`,
                  left: `${(-e.encuadre.x / e.encuadre.w) * 100}%`,
                  top: `${(-e.encuadre.y / e.encuadre.h) * 100}%`,
                }}
              />
            )}
          </div>
        ) : (
          <div key={e.id} className="mp-texto" style={{ left: pct(e.x, W), top: pct(e.y + e.h / 2 - 1.5, H), width: pct(e.w, W) }} />
        ),
      )}
      <div className="mp-lomo" />
    </div>
  );
});
