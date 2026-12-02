/**
 * Lienzo del pliego: muestra el pliego a escala y permite seleccionar, reencuadrar
 * (arrastrar dentro del hueco y rueda para zoom), intercambiar fotos arrastrando,
 * soltar fotos del panel, y en modo libre mover y redimensionar con imanes.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Formato } from '@/motor';
import { useEditor } from './estado';
import { limitarEncuadre, zoomEncuadre, type ElemFoto, type ElemTexto, type Elemento, type PliegoDoc, type Rect } from './modelo';

const PT_MM = 0.3528;

interface Props {
  pliego: PliegoDoc;
  indice: number;
  formato: Formato;
  libre: boolean;
  guias: boolean;
}

type Arrastre =
  | { tipo: 'encuadre'; id: string; x0: number; y0: number; e0: ElemFoto['encuadre']; w: number; h: number }
  | { tipo: 'mover'; id: string; x0: number; y0: number; r0: Rect }
  | { tipo: 'tirador'; id: string; x0: number; y0: number; r0: Rect; asa: string };

function lineasIman(f: Formato, pl: PliegoDoc, excluir: string, eje: 'x' | 'y'): number[] {
  const W = f.anchoPagina * 2;
  const s = f.sangrado;
  const base = eje === 'x' ? [-s, 0, W / 2, W, W + s, f.zonaSegura, W / 2 - f.zonaSegura, W / 2 + f.zonaSegura, W - f.zonaSegura] : [-s, 0, f.alto / 2, f.alto, f.alto + s, f.zonaSegura, f.alto - f.zonaSegura];
  for (const e of pl.elementos) {
    if (e.id === excluir) continue;
    if (eje === 'x') base.push(e.x, e.x + e.w, e.x + e.w / 2);
    else base.push(e.y, e.y + e.h, e.y + e.h / 2);
  }
  return base;
}

function iman(v: number, lineas: number[], tol: number): number {
  let mejor = v;
  let d = tol;
  for (const l of lineas) {
    const dd = Math.abs(l - v);
    if (dd < d) {
      d = dd;
      mejor = l;
    }
  }
  return mejor;
}

export function Lienzo({ pliego, indice, formato, libre, guias }: Props) {
  const caja = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(1);
  const [arrastre, setArrastre] = useState<Arrastre | null>(null);
  const [soltarSobre, setSoltarSobre] = useState<string | null>(null);
  const [editandoTexto, setEditandoTexto] = useState<string | null>(null);
  const proyecto = useEditor((s) => s.proyecto)!;
  const medios = useEditor((s) => s.medios);
  const seleccion = useEditor((s) => s.seleccion);
  const encuadrando = useEditor((s) => s.encuadrando);
  const ed = useEditor.getState;
  const W = formato.anchoPagina * 2;
  const H = formato.alto;

  useLayoutEffect(() => {
    const el = caja.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.parentElement!.getBoundingClientRect();
      const s = Math.min((r.width - 48) / W, (r.height - 48) / H);
      setEscala(Math.max(0.2, s));
    });
    ro.observe(el.parentElement!);
    return () => ro.disconnect();
  }, [W, H]);

  // Arrastres con el puntero (encuadre, mover, redimensionar)
  useEffect(() => {
    if (!arrastre) return;
    const mover = (ev: PointerEvent) => {
      const dx = (ev.clientX - arrastre.x0) / escala;
      const dy = (ev.clientY - arrastre.y0) / escala;
      if (arrastre.tipo === 'encuadre') {
        const e0 = arrastre.e0;
        const e = limitarEncuadre({ ...e0, x: e0.x - (dx / arrastre.w) * e0.w, y: e0.y - (dy / arrastre.h) * e0.h });
        ed().actualizarElemento(indice, arrastre.id, { encuadre: e }, `enc-${arrastre.id}`);
      } else if (arrastre.tipo === 'mover') {
        const r0 = arrastre.r0;
        const lx = lineasIman(formato, pliego, arrastre.id, 'x');
        const ly = lineasIman(formato, pliego, arrastre.id, 'y');
        const tol = 6 / escala;
        let x = r0.x + dx;
        let y = r0.y + dy;
        const sx = [iman(x, lx, tol) - x, iman(x + r0.w, lx, tol) - (x + r0.w), iman(x + r0.w / 2, lx, tol) - (x + r0.w / 2)].find((v) => v !== 0) ?? 0;
        const sy = [iman(y, ly, tol) - y, iman(y + r0.h, ly, tol) - (y + r0.h), iman(y + r0.h / 2, ly, tol) - (y + r0.h / 2)].find((v) => v !== 0) ?? 0;
        x += sx;
        y += sy;
        ed().moverElemento(indice, arrastre.id, { x, y, w: r0.w, h: r0.h }, `mover-${arrastre.id}`);
      } else {
        const r0 = arrastre.r0;
        const a = arrastre.asa;
        const lx = lineasIman(formato, pliego, arrastre.id, 'x');
        const ly = lineasIman(formato, pliego, arrastre.id, 'y');
        const tol = 6 / escala;
        let x1 = r0.x;
        let y1 = r0.y;
        let x2 = r0.x + r0.w;
        let y2 = r0.y + r0.h;
        if (a.includes('o')) x1 = iman(r0.x + dx, lx, tol);
        if (a.includes('e')) x2 = iman(r0.x + r0.w + dx, lx, tol);
        if (a.includes('n')) y1 = iman(r0.y + dy, ly, tol);
        if (a.includes('s')) y2 = iman(r0.y + r0.h + dy, ly, tol);
        if (x2 - x1 < 10 || y2 - y1 < 10) return;
        ed().moverElemento(indice, arrastre.id, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }, `tam-${arrastre.id}`);
      }
    };
    const soltar = () => setArrastre(null);
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar, { once: true });
    return () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
    };
  }, [arrastre, escala, indice, formato, pliego, ed]);

  const px = (mm: number) => mm * escala;
  const fotoDe = (id: string | null) => (id ? proyecto.fotos.find((f) => f.id === id) : undefined);

  const alPulsar = (ev: React.PointerEvent, e: Elemento) => {
    if (ev.button !== 0 || editandoTexto === e.id) return;
    ev.stopPropagation();
    ed().seleccionar(e.id);
    const r0 = { x: e.x, y: e.y, w: e.w, h: e.h };
    if (libre || e.tipo === 'texto') setArrastre({ tipo: 'mover', id: e.id, x0: ev.clientX, y0: ev.clientY, r0 });
    else if (e.tipo === 'foto' && e.fotoId && !pliego.bloqueado)
      setArrastre({ tipo: 'encuadre', id: e.id, x0: ev.clientX, y0: ev.clientY, e0: e.encuadre, w: e.w, h: e.h });
  };

  // La rueda necesita un oyente no pasivo para evitar que la página se desplace
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const h = (ev: WheelEvent) => {
      if ((ev.target as HTMLElement).closest('[data-prueba="hueco"]')) ev.preventDefault();
    };
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, []);

  const alRueda = (ev: React.WheelEvent, e: ElemFoto) => {
    if (!e.fotoId || pliego.bloqueado) return;
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const fx = (ev.clientX - r.left) / r.width;
    const fy = (ev.clientY - r.top) / r.height;
    const factor = Math.exp(ev.deltaY * 0.0015);
    ed().seleccionar(e.id);
    ed().actualizarElemento(indice, e.id, { encuadre: zoomEncuadre(e.encuadre, factor, fx, fy) }, `zoom-${e.id}`);
  };

  const soltarFoto = (ev: React.DragEvent, destino: ElemFoto | null) => {
    ev.preventDefault();
    ev.stopPropagation();
    setSoltarSobre(null);
    const fotoId = ev.dataTransfer.getData('application/x-foto');
    const desde = ev.dataTransfer.getData('application/x-hueco');
    if (destino) {
      if (desde && desde !== destino.id) ed().intercambiar(indice, desde, destino.id);
      else if (fotoId) ed().colocarFoto(indice, destino.id, fotoId);
    } else if (fotoId) void ed().anadirFotoAlPliego(indice, fotoId);
  };

  const sel = pliego.elementos.find((e) => e.id === seleccion);

  return (
    <div
      ref={caja}
      className="lienzo"
      style={{ width: px(W), height: px(H), background: pliego.fondo }}
      onPointerDown={() => {
        ed().seleccionar(null);
        setEditandoTexto(null);
      }}
      onDragOver={(ev) => {
        if (ev.dataTransfer.types.includes('application/x-foto')) ev.preventDefault();
      }}
      onDrop={(ev) => soltarFoto(ev, null)}
      data-prueba="lienzo"
    >
      {pliego.elementos.map((e) => {
        const estilo: React.CSSProperties = {
          left: px(e.x),
          top: px(e.y),
          width: px(e.w),
          height: px(e.h),
          transform: e.giro ? `rotate(${e.giro}deg)` : undefined,
        };
        if (e.tipo === 'texto') return <Texto key={e.id} e={e} estilo={estilo} escala={escala} editando={editandoTexto === e.id} alPulsar={alPulsar} alEditar={() => setEditandoTexto(e.id)} indice={indice} />;
        const f = fotoDe(e.fotoId);
        const m = e.fotoId ? medios[e.fotoId] : undefined;
        const src = m?.vista ?? m?.mini;
        const enc = e.encuadre;
        return (
          <div
            key={e.id}
            className={`elemento foto ${seleccion === e.id ? 'sel' : ''} ${soltarSobre === e.id ? 'destino' : ''} ${!e.fotoId ? 'vacio' : ''}`}
            style={estilo}
            onPointerDown={(ev) => alPulsar(ev, e)}
            onDoubleClick={() => ed().setEncuadrando(encuadrando === e.id ? null : e.id)}
            onWheel={(ev) => alRueda(ev, e)}
            onDragOver={(ev) => {
              if (ev.dataTransfer.types.includes('application/x-foto') || ev.dataTransfer.types.includes('application/x-hueco')) {
                ev.preventDefault();
                ev.stopPropagation();
                setSoltarSobre(e.id);
              }
            }}
            onDragLeave={() => setSoltarSobre((s) => (s === e.id ? null : s))}
            onDrop={(ev) => soltarFoto(ev, e)}
            data-prueba="hueco"
          >
            {src && (
              <img
                src={src}
                alt={f?.nombre ?? ''}
                draggable={false}
                style={{ width: `${100 / enc.w}%`, height: `${100 / enc.h}%`, left: `${(-enc.x / enc.w) * 100}%`, top: `${(-enc.y / enc.h) * 100}%` }}
              />
            )}
            {!e.fotoId && <span className="vacio-texto">Arrastra una foto</span>}
            {e.borde > 0 && <div className="borde" style={{ boxShadow: `inset 0 0 0 ${px(e.borde)}px ${e.colorBorde}` }} />}
            {e.fotoId && !libre && (
              <span
                className="asa-arrastre"
                draggable
                title="Arrastra a otro hueco para intercambiar"
                onPointerDown={(ev) => ev.stopPropagation()}
                onDragStart={(ev) => {
                  ev.dataTransfer.setData('application/x-hueco', e.id);
                  ev.dataTransfer.setData('application/x-foto', e.fotoId!);
                  ev.dataTransfer.effectAllowed = 'move';
                }}
              >
                ⠿
              </span>
            )}
          </div>
        );
      })}
      {/* Pliegue, sangrado y zona segura */}
      <div className="lomo-sombra" />
      {guias && (
        <>
          <div className="guia pliegue" style={{ left: px(formato.anchoPagina - formato.zonaPliegue), width: px(formato.zonaPliegue * 2) }} />
          {[0, 1].map((p) => (
            <div
              key={p}
              className="guia segura"
              style={{ left: px(p * formato.anchoPagina + formato.zonaSegura), top: px(formato.zonaSegura), width: px(formato.anchoPagina - 2 * formato.zonaSegura), height: px(H - 2 * formato.zonaSegura) }}
            />
          ))}
        </>
      )}
      {sel && (libre || sel.tipo === 'texto') && !pliego.bloqueado && (
        <div className="marco-sel" style={{ left: px(sel.x), top: px(sel.y), width: px(sel.w), height: px(sel.h) }}>
          {['n', 's', 'e', 'o', 'ne', 'no', 'se', 'so'].map((a) => (
            <span
              key={a}
              className={`tirador t-${a}`}
              onPointerDown={(ev) => {
                ev.stopPropagation();
                setArrastre({ tipo: 'tirador', id: sel.id, asa: a, x0: ev.clientX, y0: ev.clientY, r0: { x: sel.x, y: sel.y, w: sel.w, h: sel.h } });
              }}
            />
          ))}
        </div>
      )}
      {pliego.bloqueado && <div className="sello-bloqueo">Bloqueado</div>}
    </div>
  );
}

function Texto({
  e,
  estilo,
  escala,
  editando,
  alPulsar,
  alEditar,
  indice,
}: {
  e: ElemTexto;
  estilo: React.CSSProperties;
  escala: number;
  editando: boolean;
  alPulsar: (ev: React.PointerEvent, e: Elemento) => void;
  alEditar: () => void;
  indice: number;
}) {
  const seleccion = useEditor((s) => s.seleccion);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (editando && ref.current) {
      ref.current.focus();
      const r = document.createRange();
      r.selectNodeContents(ref.current);
      const s = window.getSelection();
      s?.removeAllRanges();
      s?.addRange(r);
    }
  }, [editando]);
  return (
    <div
      className={`elemento texto ${seleccion === e.id ? 'sel' : ''}`}
      style={{
        ...estilo,
        fontFamily: e.fuente === 'serif' ? 'var(--serif)' : 'var(--sans)',
        fontSize: e.tamano * PT_MM * escala,
        color: e.color,
        textAlign: e.alinear,
        fontStyle: e.cursiva ? 'italic' : 'normal',
        justifyContent: e.alinear === 'left' ? 'flex-start' : e.alinear === 'right' ? 'flex-end' : 'center',
      }}
      onPointerDown={(ev) => alPulsar(ev, e)}
      onDoubleClick={alEditar}
      data-prueba="texto"
    >
      <div
        ref={ref}
        contentEditable={editando}
        suppressContentEditableWarning
        onPointerDown={(ev) => editando && ev.stopPropagation()}
        onBlur={(ev) => useEditor.getState().actualizarElemento(indice, e.id, { texto: ev.currentTarget.innerText })}
        style={{ outline: 'none', width: '100%', whiteSpace: 'pre-wrap' }}
      >
        {e.texto}
      </div>
    </div>
  );
}
