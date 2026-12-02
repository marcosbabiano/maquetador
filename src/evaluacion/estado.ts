/**
 * Estado de la pantalla de evaluación del motor (todo local: nada sale del navegador).
 */
import { create } from 'zustand';
import {
  FORMATO_PRUEBA,
  PESOS_POR_DEFECTO,
  estiloBase,
  ordenarFotos,
  type Capitulo,
  type Formato,
  type FotoMotor,
  type ModoFotos,
  type NombreEstilo,
  type Pesos,
  type PliegoMaquetado,
  type ResultadoAlbum,
} from '@/motor';
import { saltosNormalizados } from '@/motor/paginacion';
import type { ArchivoFoto } from '@/analisis/fuente';
import { procesarArchivos, type Progreso, type Tarea } from '@/analisis/pool';
import type { AnalisisFoto, MetadatosFoto } from '@/analisis/tipos';
import { motor } from './motor-cliente';

export interface FotoApp {
  id: string;
  nombre: string;
  ruta: string;
  carpeta: string | null;
  estado: 'pendiente' | 'lista' | 'error';
  miniatura?: string;
  vista?: string;
  meta?: MetadatosFoto;
  analisis?: AnalisisFoto;
  favorita?: boolean;
}

export type ModoCapitulos = 'ninguno' | 'carpetas' | 'momentos';

export interface Config {
  formato: Formato;
  estilo: NombreEstilo;
  pliegos: number;
  modo: ModoFotos;
  fotosObjetivo: number;
  orden: 'fecha' | 'nombre';
  pesos: Pesos;
  capitulos: ModoCapitulos;
  pliegosCapitulo: Record<string, number | undefined>;
  maxFotosPliego: number;
  permitirDoble: boolean;
}

export interface Valoracion {
  voto: 1 | -1 | 0;
  nota: string;
}

export interface Superposiciones {
  caras: boolean;
  pliegue: boolean;
  seguridad: boolean;
  recorte: boolean;
}

export interface Instantanea {
  resultado: ResultadoAlbum;
  config: Config;
  etiqueta: string;
}

interface Estado {
  carpeta: string | null;
  fotos: FotoApp[];
  progreso: Progreso | null;
  config: Config;
  resultado: ResultadoAlbum | null;
  generando: boolean;
  semilla: number;
  valoraciones: Record<string, Valoracion>;
  superposiciones: Superposiciones;
  abierto: number | null;
  referencia: Instantanea | null;
  verReferencia: boolean;
  columnas: number;
  error: string | null;

  cargar: (nombre: string, archivos: ArchivoFoto[]) => void;
  setConfig: (c: Partial<Config>) => void;
  setPeso: (k: keyof Pesos, v: number) => void;
  generar: (opciones?: { regenerar?: boolean }) => Promise<void>;
  elegirAlternativa: (pliego: number, alt: number) => void;
  alternarBloqueo: (pliego: number) => void;
  votar: (pliegoId: string, voto: 1 | -1) => void;
  anotar: (pliegoId: string, nota: string) => void;
  alternarSuperposicion: (k: keyof Superposiciones) => void;
  abrir: (i: number | null) => void;
  fijarReferencia: () => void;
  setVerReferencia: (v: boolean) => void;
  setColumnas: (n: number) => void;
  alternarFavorita: (id: string) => void;
}

let tareaActual: Tarea | null = null;

const configInicial: Config = {
  formato: FORMATO_PRUEBA,
  estilo: 'clasico',
  pliegos: 30,
  modo: 'todas',
  fotosObjetivo: 100,
  orden: 'fecha',
  pesos: PESOS_POR_DEFECTO,
  capitulos: 'carpetas',
  pliegosCapitulo: {},
  maxFotosPliego: 8,
  permitirDoble: true,
};

/** Convierte las fotos analizadas al formato del motor (nitidez relativa por percentil). */
export function fotosParaMotor(fotos: FotoApp[], config: Config): { fotos: FotoMotor[]; capitulos: Capitulo[] } {
  const listas = fotos.filter((f) => f.estado === 'lista' && f.analisis);
  const nits = listas.map((f) => f.analisis!.nitidezBruta).sort((a, b) => a - b);
  const percentil = (v: number) => {
    let lo = 0;
    let hi = nits.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (nits[m]! < v) lo = m + 1;
      else hi = m;
    }
    return nits.length > 1 ? lo / (nits.length - 1) : 0.6;
  };
  let motorFotos: FotoMotor[] = listas.map((f) => ({
    id: f.id,
    nombre: f.nombre,
    ancho: f.analisis!.ancho,
    alto: f.analisis!.alto,
    fecha: f.meta?.fecha ?? null,
    valoracion: f.meta?.valoracion ?? 0,
    favorita: f.favorita,
    caras: f.analisis!.caras,
    interes: f.analisis!.interes,
    color: f.analisis!.color,
    bn: f.analisis!.bn,
    nitidez: percentil(f.analisis!.nitidezBruta),
    hash: f.analisis!.hash,
  }));
  let capitulos: Capitulo[] = [];
  if (config.capitulos === 'carpetas') {
    const nombres = [...new Set(listas.map((f) => f.carpeta ?? 'General'))];
    if (nombres.length > 1) {
      const colador = new Intl.Collator('es', { numeric: true });
      nombres.sort(colador.compare);
      capitulos = nombres.map((n) => ({ id: `c:${n}`, nombre: n.replace(/^\d+[\s._-]*/, ''), pliegos: config.pliegosCapitulo[`c:${n}`] }));
      const carpetaDe = new Map(listas.map((f) => [f.id, f.carpeta ?? 'General']));
      motorFotos = motorFotos.map((f) => ({ ...f, capituloId: `c:${carpetaDe.get(f.id)}` }));
    }
  } else if (config.capitulos === 'momentos') {
    const orden = ordenarFotos(motorFotos, config.orden);
    const saltos = saltosNormalizados(orden);
    let n = 0;
    const cap = new Map<string, string>();
    orden.forEach((f, i) => {
      if (i === 0 || saltos[i]! > 0.62) n++;
      cap.set(f.id, `m:${n}`);
    });
    capitulos = Array.from({ length: n }, (_, i) => ({ id: `m:${i + 1}`, nombre: `Momento ${i + 1}`, pliegos: config.pliegosCapitulo[`m:${i + 1}`] }));
    motorFotos = motorFotos.map((f) => ({ ...f, capituloId: cap.get(f.id) }));
  }
  return { fotos: motorFotos, capitulos };
}

export const useEval = create<Estado>((set, get) => ({
  carpeta: null,
  fotos: [],
  progreso: null,
  config: configInicial,
  resultado: null,
  generando: false,
  semilla: 0,
  valoraciones: {},
  superposiciones: { caras: false, pliegue: true, seguridad: false, recorte: false },
  abierto: null,
  referencia: null,
  verReferencia: false,
  columnas: 3,
  error: null,

  cargar(nombre, archivos) {
    tareaActual?.cancelar();
    for (const f of get().fotos) {
      if (f.miniatura) URL.revokeObjectURL(f.miniatura);
      if (f.vista) URL.revokeObjectURL(f.vista);
    }
    const colador = new Intl.Collator('es', { numeric: true });
    archivos.sort((a, b) => colador.compare(a.ruta, b.ruta));
    const fotos: FotoApp[] = archivos.map((a, i) => ({
      id: `f${i}`,
      nombre: a.file.name,
      ruta: a.ruta,
      carpeta: a.carpeta,
      estado: 'pendiente',
    }));
    const n = fotos.length;
    set({
      carpeta: nombre,
      fotos,
      resultado: null,
      progreso: { hechas: 0, total: n, desdeCache: 0 },
      valoraciones: {},
      referencia: null,
      error: null,
      config: { ...get().config, pliegos: Math.max(10, Math.min(50, Math.round(n / 3.6))), fotosObjetivo: Math.round(n * 0.7) },
    });
    // Actualizaciones agrupadas por fotograma para no saturar React
    let pendientes: { i: number; parche: Partial<FotoApp> }[] = [];
    let programado = false;
    const volcar = () => {
      programado = false;
      const lote = pendientes;
      pendientes = [];
      set((s) => {
        const copia = [...s.fotos];
        for (const { i, parche } of lote) copia[i] = { ...copia[i]!, ...parche };
        return { fotos: copia };
      });
    };
    tareaActual = procesarArchivos(
      archivos,
      (i, r) => {
        const parche: Partial<FotoApp> = r
          ? { estado: 'lista', meta: r.meta, analisis: r.analisis, miniatura: URL.createObjectURL(r.miniatura), vista: URL.createObjectURL(r.vista) }
          : { estado: 'error' };
        pendientes.push({ i, parche });
        if (!programado) {
          programado = true;
          requestAnimationFrame(volcar);
        }
      },
      (p) => set({ progreso: p }),
    );
    void tareaActual.fin.then(() => {
      if (get().fotos.length && !get().resultado) void get().generar();
    });
  },

  setConfig(c) {
    set((s) => ({ config: { ...s.config, ...c } }));
  },

  setPeso(k, v) {
    set((s) => ({ config: { ...s.config, pesos: { ...s.config.pesos, [k]: v } } }));
  },

  async generar(op) {
    const { fotos, config, resultado } = get();
    const { fotos: fm, capitulos } = fotosParaMotor(fotos, config);
    if (!fm.length) return;
    const semilla = op?.regenerar ? get().semilla + 1 : get().semilla;
    const bloqueados = (resultado?.pliegos ?? [])
      .map((p, indice) => ({ indice, pliego: p }))
      .filter((b) => b.pliego.bloqueado);
    set({ generando: true, semilla, error: null });
    try {
      const estilo = { ...estiloBase(config.estilo, config.formato), maxFotosPliego: config.maxFotosPliego, permitirDoble: config.permitirDoble };
      const r = await motor().maquetarAlbum({
        fotos: fm,
        formato: config.formato,
        estilo,
        pesos: config.pesos,
        pliegos: config.pliegos,
        capitulos,
        modo: config.modo,
        fotosObjetivo: config.fotosObjetivo,
        orden: config.orden,
        bloqueados,
        semilla,
        alternativasPorPliego: 8,
      });
      set({ resultado: r, generando: false, verReferencia: false });
    } catch (e) {
      console.error(e);
      set({ generando: false, error: 'No se pudo generar el álbum. Revisa la consola.' });
    }
  },

  elegirAlternativa(i, k) {
    set((s) => {
      if (!s.resultado) return {};
      const pliegos = [...s.resultado.pliegos];
      const p = pliegos[i]!;
      pliegos[i] = { ...p, diseno: p.alternativas[k]! } as PliegoMaquetado;
      return { resultado: { ...s.resultado, pliegos } };
    });
  },

  alternarBloqueo(i) {
    set((s) => {
      if (!s.resultado) return {};
      const pliegos = [...s.resultado.pliegos];
      pliegos[i] = { ...pliegos[i]!, bloqueado: !pliegos[i]!.bloqueado };
      return { resultado: { ...s.resultado, pliegos } };
    });
  },

  votar(id, voto) {
    set((s) => {
      const v = s.valoraciones[id] ?? { voto: 0, nota: '' };
      return { valoraciones: { ...s.valoraciones, [id]: { ...v, voto: v.voto === voto ? 0 : voto } } };
    });
  },

  anotar(id, nota) {
    set((s) => ({ valoraciones: { ...s.valoraciones, [id]: { ...(s.valoraciones[id] ?? { voto: 0 }), nota } } }));
  },

  alternarSuperposicion(k) {
    set((s) => ({ superposiciones: { ...s.superposiciones, [k]: !s.superposiciones[k] } }));
  },

  abrir(i) {
    set({ abierto: i });
  },

  fijarReferencia() {
    const { resultado, config } = get();
    if (!resultado) return;
    set({ referencia: { resultado, config, etiqueta: `A · ${new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}` } });
  },

  setVerReferencia(v) {
    set({ verReferencia: v });
  },

  setColumnas(n) {
    set({ columnas: n });
  },

  alternarFavorita(id) {
    set((s) => ({ fotos: s.fotos.map((f) => (f.id === id ? { ...f, favorita: !f.favorita } : f)) }));
  },
}));

export const estiloDe = (c: Config) => estiloBase(c.estilo, c.formato);
