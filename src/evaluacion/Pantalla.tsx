import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { desdeInput, nombreUltimaCarpeta, reabrirUltima, soportaCarpetas, type ArchivoFoto } from '@/analisis/fuente';
import { Icono } from '@/ui/controles';
import { Detalle } from './Detalle';
import { useEval } from './estado';
import { BotonCarpeta, PanelConfig } from './PanelConfig';
import { Rejilla } from './Rejilla';

async function leerEntradas(items: DataTransferItemList): Promise<ArchivoFoto[]> {
  const out: ArchivoFoto[] = [];
  const recorrer = async (e: FileSystemEntry, ruta: string): Promise<void> => {
    if (e.isFile) {
      const file = await new Promise<File>((ok, ko) => (e as FileSystemFileEntry).file(ok, ko));
      if (/\.(jpe?g|png|webp|avif)$/i.test(file.name)) {
        const partes = ruta.split('/');
        out.push({ file, ruta, carpeta: partes.length > 1 ? partes[0]! : null });
      }
    } else if (e.isDirectory) {
      const lector = (e as FileSystemDirectoryEntry).createReader();
      let lote: FileSystemEntry[];
      do {
        lote = await new Promise<FileSystemEntry[]>((ok, ko) => lector.readEntries(ok, ko));
        for (const h of lote) await recorrer(h, ruta ? `${ruta}/${h.name}` : h.name);
      } while (lote.length);
    }
  };
  const raices = Array.from(items)
    .map((i) => i.webkitGetAsEntry())
    .filter((e): e is FileSystemEntry => !!e);
  // Si se suelta una única carpeta, su contenido es la raíz
  if (raices.length === 1 && raices[0]!.isDirectory) await recorrer(raices[0]!, '');
  else for (const r of raices) await recorrer(r, r.isDirectory ? r.name : '');
  return out;
}

function Bienvenida() {
  const cargar = useEval((s) => s.cargar);
  const [ultima, setUltima] = useState<string | null>(null);
  const [encima, setEncima] = useState(false);
  useEffect(() => {
    void nombreUltimaCarpeta().then(setUltima);
  }, []);
  return (
    <div
      className="bienvenida"
      onDragOver={(e) => {
        e.preventDefault();
        setEncima(true);
      }}
      onDragLeave={() => setEncima(false)}
      onDrop={async (e) => {
        e.preventDefault();
        setEncima(false);
        const nombre = e.dataTransfer.items[0]?.webkitGetAsEntry()?.name ?? 'Fotos';
        const archivos = e.dataTransfer.items.length ? await leerEntradas(e.dataTransfer.items) : desdeInput(e.dataTransfer.files);
        if (archivos.length) cargar(nombre, archivos);
      }}
    >
      <motion.div className="caja" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
        <div className="abanico" aria-hidden>
          {[-14, -5, 5, 14].map((g, i) => (
            <motion.div
              key={i}
              initial={{ rotate: 0, y: 20, opacity: 0 }}
              animate={{ rotate: g, y: Math.abs(g) * 0.6, x: g * 5, opacity: 1 }}
              transition={{ delay: 0.15 + i * 0.07, duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            >
              <i style={{ gridRow: i % 2 ? '1 / 3' : undefined }} />
              <i />
              {i % 2 === 0 && <i />}
            </motion.div>
          ))}
        </div>
        <span className="etiqueta">Banco de pruebas del motor</span>
        <h2 style={{ marginTop: 10 }}>
          Elige una carpeta de fotos y deja que el motor <em>maquete</em> el álbum
        </h2>
        <p>
          Las fotos se analizan en este ordenador (EXIF, caras, color y nitidez) y nunca se suben a ningún sitio. Valora cada pliego con 👍 o 👎 para que
          afinemos el motor a tu criterio.
        </p>
        <div className="fila" style={{ justifyContent: 'center', gap: 10 }}>
          <BotonCarpeta grande />
          {ultima && soportaCarpetas && (
            <button
              className="boton"
              style={{ height: 46 }}
              onClick={async () => {
                const r = await reabrirUltima();
                if (r) cargar(r.nombre, r.archivos);
              }}
            >
              Reabrir «{ultima}»
            </button>
          )}
        </div>
        <div className={`soltar ${encima ? 'activo' : ''}`}>o arrastra aquí la carpeta · las subcarpetas se convierten en capítulos</div>
        <div className="garantias">
          <span>
            <Icono nombre="candado" tam={14} /> Originales solo en tu Mac
          </span>
          <span>
            <Icono nombre="capas" tam={14} /> Varios núcleos, sin bloquear
          </span>
          <span>
            <Icono nombre="ojo" tam={14} /> Detección de caras local
          </span>
        </div>
      </motion.div>
    </div>
  );
}

function Analizando() {
  const progreso = useEval((s) => s.progreso);
  const fotos = useEval((s) => s.fotos);
  const listas = fotos.filter((f) => f.miniatura).slice(-60);
  return (
    <div className="bienvenida">
      <div className="caja" style={{ width: 'min(640px, 100%)' }}>
        <span className="etiqueta">Analizando en local</span>
        <h2 style={{ fontSize: 40, marginTop: 8 }}>
          <span className="num">{progreso?.hechas ?? 0}</span> <span style={{ color: 'var(--tinta-3)' }}>/ {progreso?.total ?? 0}</span>
        </h2>
        <div className="progreso" style={{ height: 6, marginTop: 18 }}>
          <div style={{ width: `${((progreso?.hechas ?? 0) / Math.max(1, progreso?.total ?? 1)) * 100}%` }} />
        </div>
        <p style={{ marginBottom: 10 }}>EXIF y valoraciones de Lightroom, orientación, caras, color, nitidez y huella de cada foto.</p>
        <div className="tira-fotos">
          {listas.map((f) => (
            <motion.img key={f.id} src={f.miniatura} alt="" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.3 }} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function Pantalla() {
  const carpeta = useEval((s) => s.carpeta);
  const resultado = useEval((s) => s.resultado);
  const generando = useEval((s) => s.generando);
  const error = useEval((s) => s.error);
  const generar = useEval((s) => s.generar);
  const abierto = useEval((s) => s.abierto);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (abierto != null || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || e.metaKey || e.ctrlKey) return;
      if (e.key.toLowerCase() === 'g') void generar();
      if (e.key.toLowerCase() === 'r') void generar({ regenerar: true });
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [generar, abierto]);

  if (!carpeta)
    return (
      <div className="principal">
        <Bienvenida />
      </div>
    );
  return (
    <div className="cuerpo">
      <PanelConfig />
      <main className="principal">
        {error && <div className="avisos-album" style={{ marginTop: 16 }}>{error}</div>}
        {resultado ? <Rejilla /> : <Analizando />}
        {generando && !resultado && (
          <div className="cargando">
            <div className="girando" />
          </div>
        )}
        <Detalle />
      </main>
    </div>
  );
}
