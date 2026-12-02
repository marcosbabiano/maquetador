import { useMemo, useRef, useState } from 'react';
import { desdeInput, elegirCarpeta, soportaCarpetas } from '@/analisis/fuente';
import { Icono, Segmentado } from '@/ui/controles';
import { useEditor } from './estado';
import { fotosDePliego } from './modelo';

type Filtro = 'todas' | 'sin-usar' | 'usadas' | 'repetidas';

export function BotonImportar({ texto = 'Añadir fotos', primario = false }: { texto?: string; primario?: boolean }) {
  const importar = useEditor((s) => s.importar);
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        className={`boton ${primario ? 'primario' : ''}`}
        onClick={async () => {
          if (soportaCarpetas) {
            const r = await elegirCarpeta();
            if (r) importar(r.archivos, r.nombre);
          } else input.current?.click();
        }}
      >
        <Icono nombre="carpeta" /> {texto}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        webkitdirectory=""
        data-prueba="entrada-carpeta"
        onChange={(e) => {
          if (e.target.files?.length) {
            const raiz = (e.target.files[0] as File & { webkitRelativePath?: string }).webkitRelativePath?.split('/')[0] ?? 'Fotos';
            importar(desdeInput(e.target.files), raiz);
          }
        }}
      />
    </>
  );
}

export function PanelFotos() {
  const proyecto = useEditor((s) => s.proyecto)!;
  const medios = useEditor((s) => s.medios);
  const importando = useEditor((s) => s.importando);
  const actual = useEditor((s) => s.actual);
  const irA = useEditor((s) => s.irA);
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [capitulo, setCapitulo] = useState<string>('todos');

  const usos = useMemo(() => {
    const m = new Map<string, number[]>();
    proyecto.pliegos.forEach((p, i) => fotosDePliego(p).forEach((f) => m.set(f, [...(m.get(f) ?? []), i])));
    return m;
  }, [proyecto.pliegos]);

  const fotos = useMemo(() => {
    const col = new Intl.Collator('es', { numeric: true });
    let lista = [...proyecto.fotos].sort((a, b) => (a.fecha ?? 0) - (b.fecha ?? 0) || col.compare(a.nombre, b.nombre));
    if (capitulo !== 'todos') lista = lista.filter((f) => `c:${f.carpeta}` === capitulo || (capitulo === 'general' && !f.carpeta));
    if (filtro === 'sin-usar') lista = lista.filter((f) => !usos.has(f.id));
    if (filtro === 'usadas') lista = lista.filter((f) => usos.has(f.id));
    if (filtro === 'repetidas') lista = lista.filter((f) => (usos.get(f.id)?.length ?? 0) > 1);
    return lista;
  }, [proyecto.fotos, filtro, capitulo, usos]);

  const sinUsar = proyecto.fotos.filter((f) => !usos.has(f.id)).length;
  const repetidas = [...usos.values()].filter((v) => v.length > 1).length;

  return (
    <aside className="panel-fotos">
      <div className="cabeza-panel">
        <div className="fila" style={{ justifyContent: 'space-between' }}>
          <span className="etiqueta" style={{ margin: 0 }}>
            Fotos · {proyecto.fotos.length}
          </span>
          <BotonImportar texto="Añadir" />
        </div>
        {importando && (
          <div style={{ marginTop: 10 }}>
            <div className="ayuda" style={{ marginTop: 0 }}>
              Analizando {importando.hechas} de {importando.total}…
            </div>
            <div className="progreso">
              <div style={{ width: `${(importando.hechas / Math.max(1, importando.total)) * 100}%` }} />
            </div>
          </div>
        )}
        <div style={{ marginTop: 10 }}>
          <Segmentado<Filtro>
            opciones={[
              { valor: 'todas', texto: 'Todas' },
              { valor: 'sin-usar', texto: `Sin usar ${sinUsar ? sinUsar : ''}` },
              { valor: 'usadas', texto: 'Usadas' },
              { valor: 'repetidas', texto: `Repes ${repetidas ? repetidas : ''}` },
            ]}
            valor={filtro}
            onChange={setFiltro}
          />
        </div>
        {proyecto.capitulos.length > 1 && (
          <select className="selector" value={capitulo} onChange={(e) => setCapitulo(e.target.value)} style={{ marginTop: 8 }}>
            <option value="todos">Todos los capítulos</option>
            {proyecto.capitulos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="rejilla-fotos">
        {fotos.map((f) => {
          const u = usos.get(f.id);
          const m = medios[f.id];
          return (
            <div
              key={f.id}
              className={`miniatura ${u ? 'usada' : ''} ${u?.includes(actual) ? 'aqui' : ''}`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-foto', f.id);
                e.dataTransfer.effectAllowed = 'copyMove';
              }}
              onDoubleClick={() => u && irA(u[0]!)}
              title={`${f.nombre}${u ? ` · pliego ${u.map((i) => i + 1).join(', ')}` : ' · sin usar'}`}
              data-prueba="miniatura"
            >
              {m?.mini ? <img src={m.mini} alt="" loading="lazy" decoding="async" draggable={false} /> : <span className="sin-imagen" />}
              {u && <span className={`uso ${u.length > 1 ? 'repe' : ''}`}>{u.length > 1 ? `×${u.length}` : u[0]! + 1}</span>}
              {f.valoracion > 0 && <span className="estrellas">{'★'.repeat(Math.min(5, f.valoracion))}</span>}
            </div>
          );
        })}
        {!proyecto.fotos.length && !importando && (
          <div className="vacio-panel">
            <p>Este proyecto aún no tiene fotos.</p>
            <BotonImportar texto="Elegir carpeta" primario />
          </div>
        )}
      </div>
      {!medios && soportaCarpetas && null}
    </aside>
  );
}
