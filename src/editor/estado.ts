/**
 * Estado del editor: proyecto abierto, historial (deshacer/rehacer), selección,
 * autoguardado local y sincronización con la nube.
 */
import { create } from 'zustand';
import { produce } from 'immer';
import {
  estiloBase,
  pesosCompletos,
  ordenarFotos,
  type DisenoPliego,
  type EntradaAlbum,
  type FotoMotor,
  type ModoFotos,
  type NombreEstilo,
} from '@/motor';
import { saltosNormalizados } from '@/motor/paginacion';
import { leerCache } from '@/analisis/cache';
import type { ArchivoFoto } from '@/analisis/fuente';
import { procesarArchivos, type Progreso, type Tarea } from '@/analisis/pool';
import { huellaArchivo } from '@/analisis/cache';
import { ErrorNube } from '@/datos/nube';
import { motor } from '@/evaluacion/motor-cliente';
import { cambiarEstadoNube, conectadoANube, guardarLocal, leerLocal, subirNube } from './almacen';
import {
  elementosDesdeDiseno,
  encuadrePara,
  fotoAMotor,
  fotosDePliego,
  idCorto,
  reajustarEncuadre,
  type Capitulo,
  type ElemFoto,
  type ElemTexto,
  type Elemento,
  type FotoDoc,
  type PliegoDoc,
  type Proyecto,
  type Rect,
} from './modelo';

export interface Medios {
  mini?: string;
  vista?: string;
}

export type EstadoGuardado = 'guardado' | 'pendiente' | 'guardando' | 'error';
export type EstadoNube = 'local' | 'sincronizado' | 'pendiente' | 'sincronizando' | 'conflicto' | 'error';

export interface OpcionesMaquetar {
  pliegos: number;
  estilo: NombreEstilo;
  modo: ModoFotos;
  fotosObjetivo: number;
  capitulosPliegos: Record<string, number | undefined>;
  maxFotosPliego: number;
  permitirDoble: boolean;
  semilla?: number;
}

interface EstadoEditor {
  proyecto: Proyecto | null;
  pasado: Proyecto[];
  futuro: Proyecto[];
  claveUltima: string | null;
  horaUltima: number;
  actual: number;
  seleccion: string | null;
  encuadrando: string | null;
  vista: 'pliego' | 'general';
  guardado: EstadoGuardado;
  nube: EstadoNube;
  errorNube: string | null;
  medios: Record<string, Medios>;
  importando: Progreso | null;
  trabajando: string | null;
  alternativas: { pliegoId: string; disenos: DisenoPliego[] } | null;
  aviso: string | null;

  abrir: (id: string) => Promise<boolean>;
  abrirProyecto: (p: Proyecto) => void;
  cerrar: () => void;
  cambiar: (receta: (p: Proyecto) => void, clave?: string) => void;
  deshacer: () => void;
  rehacer: () => void;
  irA: (i: number) => void;
  seleccionar: (id: string | null) => void;
  setEncuadrando: (id: string | null) => void;
  setVista: (v: 'pliego' | 'general') => void;
  avisar: (texto: string | null) => void;

  importar: (archivos: ArchivoFoto[], carpeta: string) => void;
  maquetar: (op: OpcionesMaquetar) => Promise<void>;
  recomponer: (i: number, fotoIds?: string[]) => Promise<void>;
  cargarAlternativas: (i: number) => Promise<void>;
  aplicarAlternativa: (i: number, d: DisenoPliego) => void;

  colocarFoto: (i: number, elemId: string, fotoId: string) => void;
  intercambiar: (i: number, a: string, b: string) => void;
  anadirFotoAlPliego: (i: number, fotoId: string) => Promise<void>;
  quitarFoto: (i: number, elemId: string) => Promise<void>;
  vaciarHueco: (i: number, elemId: string) => void;
  moverElemento: (i: number, elemId: string, r: Rect, clave: string) => void;
  actualizarElemento: (i: number, elemId: string, cambios: Partial<ElemFoto> | Partial<ElemTexto>, clave?: string) => void;
  anadirTexto: (i: number) => void;
  anadirHueco: (i: number) => void;
  borrarElemento: (i: number, elemId: string) => void;
  traerAlFrente: (i: number, elemId: string) => void;
  setFondo: (i: number, color: string) => void;
  moverPliego: (de: number, a: number) => void;
  anadirPliego: (despuesDe: number) => void;
  borrarPliego: (i: number) => void;
  duplicarPliego: (i: number) => void;
  alternarBloqueo: (i: number) => void;
  sincronizarAhora: () => Promise<void>;
}

let tareaImport: Tarea | null = null;
let temporizadorLocal: ReturnType<typeof setTimeout> | null = null;
let temporizadorNube: ReturnType<typeof setTimeout> | null = null;

/** Nitidez relativa (percentil) y capítulos para pasar las fotos al motor. */
export function fotosParaMotor(p: Proyecto, ids?: Set<string>): FotoMotor[] {
  const nits = p.fotos.map((f) => f.nitidezBruta).sort((a, b) => a - b);
  const percentil = (v: number) => {
    let lo = 0;
    while (lo < nits.length && nits[lo]! < v) lo++;
    return nits.length > 1 ? lo / (nits.length - 1) : 0.6;
  };
  const capDe = capituloDeFotos(p);
  return p.fotos.filter((f) => !ids || ids.has(f.id)).map((f) => fotoAMotor(f, percentil(f.nitidezBruta), capDe.get(f.id)));
}

/** Capítulo de cada foto: por subcarpeta si hay varias; si no, el primero. */
export function capituloDeFotos(p: Proyecto): Map<string, string> {
  const m = new Map<string, string>();
  const porCarpeta = new Map(p.capitulos.map((c) => [c.id, c] as const));
  for (const f of p.fotos) {
    const id = f.carpeta && porCarpeta.has(`c:${f.carpeta}`) ? `c:${f.carpeta}` : p.capitulos[0]?.id ?? 'general';
    m.set(f.id, id);
  }
  return m;
}

function capitulosDesdeCarpetas(fotos: FotoDoc[]): Capitulo[] {
  const nombres = [...new Set(fotos.map((f) => f.carpeta).filter((c): c is string => !!c))];
  if (nombres.length < 2) return [{ id: 'general', nombre: 'General' }];
  const col = new Intl.Collator('es', { numeric: true });
  nombres.sort(col.compare);
  return nombres.map((n) => ({ id: `c:${n}`, nombre: n.replace(/^\d+[\s._-]*/, '') || n }));
}

function indiceOrden(p: Proyecto): Map<string, number> {
  return new Map(ordenarFotos(fotosParaMotor(p)).map((f, i) => [f.id, i] as const));
}

function estiloDe(p: Proyecto, maxFotos = 8, permitirDoble = true) {
  return { ...estiloBase(p.estilo, p.formato), maxFotosPliego: maxFotos, permitirDoble };
}

function pliegoVacio(capituloId: string): PliegoDoc {
  return { id: idCorto(), capituloId, bloqueado: false, fondo: '#ffffff', elementos: [] };
}

export const useEditor = create<EstadoEditor>((set, get) => {
  const programarGuardado = () => {
    set({ guardado: 'pendiente' });
    if (temporizadorLocal) clearTimeout(temporizadorLocal);
    temporizadorLocal = setTimeout(async () => {
      const p = get().proyecto;
      if (!p) return;
      set({ guardado: 'guardando' });
      try {
        await guardarLocal(p);
        set({ guardado: 'guardado' });
      } catch {
        set({ guardado: 'error' });
      }
    }, 400);
    if (temporizadorNube) clearTimeout(temporizadorNube);
    if (get().nube !== 'local') set({ nube: 'pendiente' });
    temporizadorNube = setTimeout(() => void get().sincronizarAhora(), 2500);
  };

  const cargarMedios = async (fotos: FotoDoc[]) => {
    const nuevos: Record<string, Medios> = {};
    await Promise.all(
      fotos.map(async (f) => {
        if (get().medios[f.id]) return;
        const r = await leerCache(f.huella);
        if (r) nuevos[f.id] = { mini: URL.createObjectURL(r.miniatura), vista: URL.createObjectURL(r.vista) };
      }),
    );
    set((s) => ({ medios: { ...s.medios, ...nuevos } }));
  };

  const contexto = (p: Proyecto) => ({
    formato: p.formato,
    estilo: estiloDe(p),
    pesos: pesosCompletos(),
    indiceOrden: indiceOrden(p),
    alternativas: 8,
  });

  return {
    proyecto: null,
    pasado: [],
    futuro: [],
    claveUltima: null,
    horaUltima: 0,
    actual: 0,
    seleccion: null,
    encuadrando: null,
    vista: 'pliego',
    guardado: 'guardado',
    nube: 'local',
    errorNube: null,
    medios: {},
    importando: null,
    trabajando: null,
    alternativas: null,
    aviso: null,

    async abrir(id) {
      const p = await leerLocal(id);
      if (!p) return false;
      get().abrirProyecto(p);
      return true;
    },

    abrirProyecto(p) {
      for (const m of Object.values(get().medios)) {
        if (m.mini) URL.revokeObjectURL(m.mini);
        if (m.vista) URL.revokeObjectURL(m.vista);
      }
      set({ proyecto: p, pasado: [], futuro: [], actual: 0, seleccion: null, encuadrando: null, vista: 'pliego', medios: {}, alternativas: null, guardado: 'guardado' });
      void cargarMedios(p.fotos);
      void conectadoANube().then((ok) => set({ nube: ok ? (p.revisionServidor ? 'sincronizado' : 'pendiente') : 'local' }));
      void guardarLocal(p);
    },

    cerrar() {
      tareaImport?.cancelar();
      set({ proyecto: null });
    },

    cambiar(receta, clave) {
      const antes = get().proyecto;
      if (!antes) return;
      const despues = produce(antes, (b) => {
        receta(b);
        b.actualizado = Date.now();
        if (b.estado === 'pendiente' && b.pliegos.length) b.estado = 'en_edicion';
      });
      if (despues.estado !== antes.estado && despues.revisionServidor) void cambiarEstadoNube(despues.id, despues.estado);
      if (despues === antes) return;
      const ahora = Date.now();
      const agrupar = clave && clave === get().claveUltima && ahora - get().horaUltima < 900;
      set((s) => ({
        proyecto: despues,
        pasado: agrupar ? s.pasado : [...s.pasado.slice(-299), antes],
        futuro: [],
        claveUltima: clave ?? null,
        horaUltima: ahora,
      }));
      programarGuardado();
    },

    deshacer() {
      const { pasado, proyecto } = get();
      if (!pasado.length || !proyecto) return;
      const previo = pasado[pasado.length - 1]!;
      set((s) => ({ proyecto: previo, pasado: s.pasado.slice(0, -1), futuro: [proyecto, ...s.futuro], claveUltima: null, actual: Math.min(s.actual, Math.max(0, previo.pliegos.length - 1)) }));
      programarGuardado();
    },

    rehacer() {
      const { futuro, proyecto } = get();
      if (!futuro.length || !proyecto) return;
      const sig = futuro[0]!;
      set((s) => ({ proyecto: sig, futuro: s.futuro.slice(1), pasado: [...s.pasado, proyecto], claveUltima: null, actual: Math.min(s.actual, Math.max(0, sig.pliegos.length - 1)) }));
      programarGuardado();
    },

    irA(i) {
      const n = get().proyecto?.pliegos.length ?? 0;
      set({ actual: Math.max(0, Math.min(n - 1, i)), seleccion: null, encuadrando: null, alternativas: null, vista: 'pliego' });
    },
    seleccionar: (id) => set({ seleccion: id, encuadrando: get().encuadrando === id ? id : null }),
    setEncuadrando: (id) => set({ encuadrando: id, seleccion: id ?? get().seleccion }),
    setVista: (v) => set({ vista: v }),
    avisar: (texto) => set({ aviso: texto }),

    importar(archivos, carpeta) {
      const p = get().proyecto;
      if (!p) return;
      tareaImport?.cancelar();
      const existentes = new Set(p.fotos.map((f) => f.huella));
      const nuevos = archivos.filter((a) => !existentes.has(huellaArchivo(a.file, a.ruta)));
      if (!nuevos.length) return;
      set({ importando: { hechas: 0, total: nuevos.length, desdeCache: 0 } });
      const lote: FotoDoc[] = [];
      const medios: Record<string, Medios> = {};
      let volcar: ReturnType<typeof setTimeout> | null = null;
      const vaciar = () => {
        volcar = null;
        if (!lote.length) return;
        const llegadas = lote.splice(0);
        const m = { ...medios };
        get().cambiar((b) => {
          b.fotos.push(...llegadas);
          b.carpeta = b.carpeta ?? carpeta;
          b.capitulos = capitulosDesdeCarpetas(b.fotos);
        }, 'importar');
        set((s) => ({ medios: { ...s.medios, ...m } }));
      };
      tareaImport = procesarArchivos(
        nuevos,
        (i, r) => {
          if (!r) return;
          const a = nuevos[i]!;
          const id = idCorto();
          lote.push({
            id,
            nombre: a.file.name,
            ruta: a.ruta,
            huella: huellaArchivo(a.file, a.ruta),
            carpeta: a.carpeta,
            ancho: r.analisis.ancho,
            alto: r.analisis.alto,
            fecha: r.meta.fecha,
            valoracion: r.meta.valoracion,
            caras: r.analisis.caras,
            interes: r.analisis.interes,
            color: r.analisis.color,
            bn: r.analisis.bn,
            nitidezBruta: r.analisis.nitidezBruta,
            hash: r.analisis.hash,
          });
          medios[id] = { mini: URL.createObjectURL(r.miniatura), vista: URL.createObjectURL(r.vista) };
          if (!volcar) volcar = setTimeout(vaciar, 250);
        },
        (pr) => set({ importando: pr }),
      );
      void tareaImport.fin.then(() => {
        vaciar();
        set({ importando: null });
      });
    },

    async maquetar(op) {
      const p = get().proyecto;
      if (!p || !p.fotos.length) return;
      set({ trabajando: 'Maquetando el álbum…' });
      try {
        // Los pliegos bloqueados se conservan; el resto se genera de nuevo.
        const bloqueados = p.pliegos.map((pl, i) => ({ pl, i })).filter((x) => x.pl.bloqueado);
        const usadasBloq = new Set(bloqueados.flatMap((x) => fotosDePliego(x.pl)));
        const libres = Math.max(1, op.pliegos - bloqueados.length);
        const fm = fotosParaMotor(p).filter((f) => !usadasBloq.has(f.id));
        const estilo = { ...estiloBase(op.estilo, p.formato), maxFotosPliego: op.maxFotosPliego, permitirDoble: op.permitirDoble };
        const entrada: EntradaAlbum = {
          fotos: fm,
          formato: p.formato,
          estilo,
          pliegos: libres,
          capitulos: p.capitulos.map((c) => ({ id: c.id, nombre: c.nombre, pliegos: op.capitulosPliegos[c.id] })),
          modo: op.modo,
          fotosObjetivo: op.fotosObjetivo,
          semilla: op.semilla,
          alternativasPorPliego: 1,
        };
        const r = await motor().maquetarAlbum(entrada);
        get().cambiar((b) => {
          b.estilo = op.estilo;
          const nuevos: PliegoDoc[] = r.pliegos.map((pl) => ({
            id: idCorto(),
            capituloId: pl.capituloId,
            bloqueado: false,
            fondo: '#ffffff',
            familia: pl.diseno.familia,
            elementos: elementosDesdeDiseno(pl.diseno),
          }));
          const res: PliegoDoc[] = [];
          let k = 0;
          const total = nuevos.length + bloqueados.length;
          for (let i = 0; i < total; i++) {
            const bl = bloqueados.find((x) => x.i === i);
            if (bl) res.push(bl.pl as PliegoDoc);
            else if (k < nuevos.length) res.push(nuevos[k++]!);
          }
          while (k < nuevos.length) res.push(nuevos[k++]!);
          b.pliegos = res;
        });
        set({ actual: 0, seleccion: null, aviso: r.avisos.length ? r.avisos.join(' ') : null });
      } finally {
        set({ trabajando: null });
      }
    },

    async recomponer(i, fotoIds) {
      const p = get().proyecto;
      const pl = p?.pliegos[i];
      if (!p || !pl) return;
      const ids = fotoIds ?? fotosDePliego(pl);
      if (!ids.length) {
        get().cambiar((b) => {
          b.pliegos[i]!.elementos = b.pliegos[i]!.elementos.filter((e) => e.tipo === 'texto');
        });
        return;
      }
      const fm = fotosParaMotor(p, new Set(ids));
      const alts = await motor().componerPliego(fm, { ...contexto(p), familiaPreferida: pl.familia });
      const d = alts[0];
      if (!d) return;
      get().cambiar((b) => {
        const t = b.pliegos[i]!;
        t.elementos = [...t.elementos.filter((e) => e.tipo === 'texto'), ...elementosDesdeDiseno(d)];
        t.familia = d.familia;
      });
      set({ alternativas: { pliegoId: pl.id, disenos: alts }, seleccion: null });
    },

    async cargarAlternativas(i) {
      const p = get().proyecto;
      const pl = p?.pliegos[i];
      if (!p || !pl) return;
      const ids = fotosDePliego(pl);
      if (!ids.length) return set({ alternativas: { pliegoId: pl.id, disenos: [] } });
      set({ trabajando: 'Buscando alternativas…' });
      try {
        const alts = await motor().componerPliego(fotosParaMotor(p, new Set(ids)), contexto(p));
        set({ alternativas: { pliegoId: pl.id, disenos: alts } });
      } finally {
        set({ trabajando: null });
      }
    },

    aplicarAlternativa(i, d) {
      get().cambiar((b) => {
        const t = b.pliegos[i]!;
        t.elementos = [...t.elementos.filter((e) => e.tipo === 'texto'), ...elementosDesdeDiseno(d)];
        t.familia = d.familia;
      }, `alt-${i}`);
      set({ seleccion: null });
    },

    colocarFoto(i, elemId, fotoId) {
      const p = get().proyecto;
      const foto = p?.fotos.find((f) => f.id === fotoId);
      if (!foto) return;
      get().cambiar((b) => {
        const e = b.pliegos[i]!.elementos.find((x) => x.id === elemId);
        if (!e || e.tipo !== 'foto') return;
        e.fotoId = fotoId;
        e.encuadre = encuadrePara(foto, e.w / e.h);
      });
    },

    intercambiar(i, a, bId) {
      const p = get().proyecto;
      if (!p) return;
      get().cambiar((b) => {
        const els = b.pliegos[i]!.elementos;
        const ea = els.find((x) => x.id === a);
        const eb = els.find((x) => x.id === bId);
        if (!ea || !eb || ea.tipo !== 'foto' || eb.tipo !== 'foto') return;
        const fa = ea.fotoId;
        const fb = eb.fotoId;
        ea.fotoId = fb;
        eb.fotoId = fa;
        const fotoA = p.fotos.find((f) => f.id === fb);
        const fotoB = p.fotos.find((f) => f.id === fa);
        if (fotoA) ea.encuadre = encuadrePara(fotoA, ea.w / ea.h);
        if (fotoB) eb.encuadre = encuadrePara(fotoB, eb.w / eb.h);
      });
    },

    async anadirFotoAlPliego(i, fotoId) {
      const pl = get().proyecto?.pliegos[i];
      if (!pl) return;
      if (pl.bloqueado) return get().avisar('El pliego está bloqueado: desbloquéalo para añadir fotos.');
      const ids = fotosDePliego(pl);
      if (ids.includes(fotoId)) return;
      await get().recomponer(i, [...ids, fotoId]);
    },

    async quitarFoto(i, elemId) {
      const pl = get().proyecto?.pliegos[i];
      if (!pl) return;
      const e = pl.elementos.find((x) => x.id === elemId);
      if (!e || e.tipo !== 'foto') return;
      if (pl.bloqueado || !e.fotoId) return get().borrarElemento(i, elemId);
      const ids = fotosDePliego(pl).filter((f) => f !== e.fotoId);
      await get().recomponer(i, ids);
    },

    vaciarHueco(i, elemId) {
      get().cambiar((b) => {
        const e = b.pliegos[i]!.elementos.find((x) => x.id === elemId);
        if (e && e.tipo === 'foto') e.fotoId = null;
      });
    },

    moverElemento(i, elemId, r, clave) {
      const p = get().proyecto;
      get().cambiar((b) => {
        const e = b.pliegos[i]!.elementos.find((x) => x.id === elemId);
        if (!e) return;
        const cambiaForma = Math.abs(e.w / e.h - r.w / r.h) > 1e-4;
        Object.assign(e, r);
        if (e.tipo === 'foto' && e.fotoId && cambiaForma) {
          const f = p?.fotos.find((x) => x.id === e.fotoId);
          if (f) e.encuadre = reajustarEncuadre(e.encuadre, f, r.w / r.h);
        }
      }, clave);
    },

    actualizarElemento(i, elemId, cambios, clave) {
      get().cambiar((b) => {
        const e = b.pliegos[i]!.elementos.find((x) => x.id === elemId);
        if (e) Object.assign(e, cambios);
      }, clave);
    },

    anadirTexto(i) {
      const p = get().proyecto;
      if (!p) return;
      const id = idCorto();
      const W = p.formato.anchoPagina;
      get().cambiar((b) => {
        b.pliegos[i]!.elementos.push({
          id,
          tipo: 'texto',
          x: W * 1.15,
          y: p.formato.alto * 0.42,
          w: W * 0.7,
          h: p.formato.alto * 0.16,
          giro: 0,
          texto: 'Escribe aquí',
          fuente: 'serif',
          tamano: 28,
          color: '#2a241f',
          alinear: 'center',
          cursiva: true,
        });
      });
      set({ seleccion: id });
    },

    anadirHueco(i) {
      const p = get().proyecto;
      if (!p) return;
      const id = idCorto();
      const W = p.formato.anchoPagina;
      get().cambiar((b) => {
        b.pliegos[i]!.elementos.push({
          id,
          tipo: 'foto',
          x: W * 0.25,
          y: p.formato.alto * 0.25,
          w: W * 0.5,
          h: p.formato.alto * 0.5,
          giro: 0,
          fotoId: null,
          encuadre: { x: 0, y: 0, w: 1, h: 1 },
          borde: 0,
          colorBorde: '#ffffff',
        });
      });
      set({ seleccion: id });
    },

    borrarElemento(i, elemId) {
      get().cambiar((b) => {
        const pl = b.pliegos[i]!;
        pl.elementos = pl.elementos.filter((e) => e.id !== elemId);
      });
      set({ seleccion: null, encuadrando: null });
    },

    traerAlFrente(i, elemId) {
      get().cambiar((b) => {
        const pl = b.pliegos[i]!;
        const e = pl.elementos.find((x) => x.id === elemId);
        if (!e) return;
        pl.elementos = [...pl.elementos.filter((x) => x.id !== elemId), e as Elemento];
      });
    },

    setFondo(i, color) {
      get().cambiar((b) => {
        b.pliegos[i]!.fondo = color;
      }, `fondo-${i}`);
    },

    moverPliego(de, a) {
      if (de === a) return;
      get().cambiar((b) => {
        const [x] = b.pliegos.splice(de, 1);
        if (x) b.pliegos.splice(a, 0, x);
      });
      set({ actual: a });
    },

    anadirPliego(despuesDe) {
      const p = get().proyecto;
      if (!p) return;
      const cap = p.pliegos[despuesDe]?.capituloId ?? p.capitulos[0]?.id ?? 'general';
      get().cambiar((b) => {
        b.pliegos.splice(despuesDe + 1, 0, pliegoVacio(cap));
      });
      set({ actual: despuesDe + 1, seleccion: null });
    },

    borrarPliego(i) {
      get().cambiar((b) => {
        b.pliegos.splice(i, 1);
      });
      set((s) => ({ actual: Math.max(0, Math.min(s.actual, (s.proyecto?.pliegos.length ?? 1) - 1)), seleccion: null }));
    },

    duplicarPliego(i) {
      get().cambiar((b) => {
        const o = b.pliegos[i]!;
        b.pliegos.splice(i + 1, 0, { ...JSON.parse(JSON.stringify(o)), id: idCorto(), bloqueado: false });
      });
      set({ actual: i + 1 });
    },

    alternarBloqueo(i) {
      get().cambiar((b) => {
        b.pliegos[i]!.bloqueado = !b.pliegos[i]!.bloqueado;
      });
    },

    async sincronizarAhora() {
      const p = get().proyecto;
      if (!p) return;
      if (!(await conectadoANube())) return set({ nube: 'local' });
      if (get().nube === 'sincronizando') return;
      set({ nube: 'sincronizando', errorNube: null });
      try {
        const enviado = p;
        const rev = await subirNube(enviado);
        // Solo se actualiza la revisión (sin tocar el historial)
        set((s) => ({
          proyecto: s.proyecto ? { ...s.proyecto, revisionServidor: rev } : s.proyecto,
          nube: s.proyecto === enviado ? 'sincronizado' : 'pendiente',
        }));
        const actual = get().proyecto;
        if (actual) void guardarLocal(actual);
        if (get().nube === 'pendiente') {
          if (temporizadorNube) clearTimeout(temporizadorNube);
          temporizadorNube = setTimeout(() => void get().sincronizarAhora(), 1500);
        }
      } catch (e) {
        if (e instanceof ErrorNube && e.estado === 409) set({ nube: 'conflicto', errorNube: 'Hay una versión más reciente en la nube.' });
        else set({ nube: 'error', errorNube: e instanceof Error ? e.message : 'Error de red' });
      }
    },
  };
});

/** Capítulos automáticos por momentos (saltos de hora) — útil si no hay subcarpetas. */
export function capitulosPorMomentos(p: Proyecto): Capitulo[] {
  const orden = ordenarFotos(fotosParaMotor(p));
  const saltos = saltosNormalizados(orden);
  let n = 0;
  orden.forEach((_, i) => {
    if (i === 0 || saltos[i]! > 0.62) n++;
  });
  return Array.from({ length: n }, (_, i) => ({ id: `m:${i + 1}`, nombre: `Parte ${i + 1}` }));
}
