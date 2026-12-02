/**
 * Exporta las valoraciones (👍/👎 y notas) junto con la estructura de cada pliego.
 * No incluye imágenes: solo medidas, puntuaciones y metadatos para ajustar el motor.
 */
import { fotosParaMotor, useEval } from './estado';

export function exportarValoraciones() {
  const s = useEval.getState();
  if (!s.resultado) return;
  const { fotos } = fotosParaMotor(s.fotos, s.config);
  const porId = new Map(fotos.map((f) => [f.id, f]));
  const datos = {
    tipo: 'valoraciones-motor',
    version: 1,
    fecha: new Date().toISOString(),
    config: { ...s.config },
    metricas: s.resultado.metricas,
    pliegos: s.resultado.pliegos.map((p, i) => ({
      indice: i + 1,
      capitulo: p.capituloId,
      bloqueado: p.bloqueado,
      voto: s.valoraciones[p.id]?.voto ?? 0,
      nota: s.valoraciones[p.id]?.nota ?? '',
      familia: p.diseno.familia,
      esquema: p.diseno.esquemaId,
      total: p.diseno.total,
      desglose: p.diseno.desglose,
      alternativaElegida: p.alternativas.findIndex((a) => a.esquemaId === p.diseno.esquemaId),
      huecos: p.diseno.huecos.map((h) => {
        const f = porId.get(h.fotoId);
        return {
          rect: h.rect,
          encuadre: h.encuadre,
          rol: h.rol,
          foto: f && {
            nombre: f.nombre,
            ancho: f.ancho,
            alto: f.alto,
            fecha: f.fecha,
            valoracion: f.valoracion,
            caras: f.caras.length,
          },
        };
      }),
    })),
  };
  const blob = new Blob([JSON.stringify(datos, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `valoraciones-${(s.carpeta ?? 'album').replace(/[^\w-]+/g, '_')}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
