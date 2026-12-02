/**
 * Modo selección: elige las mejores fotos para un número objetivo, quitando
 * ráfagas casi iguales y manteniendo todos los momentos del día representados.
 */
import { saltosNormalizados } from './paginacion';
import { importancia, sonSimilares } from './similitud';
import type { FotoMotor } from './tipos';

export interface ResultadoSeleccion {
  elegidas: FotoMotor[];
  descartadas: FotoMotor[];
}

export function seleccionar(fotosOrdenadas: FotoMotor[], objetivo: number): ResultadoSeleccion {
  const validas = fotosOrdenadas.filter((f) => f.valoracion >= 0);
  const rechazadas = fotosOrdenadas.filter((f) => f.valoracion < 0);
  if (validas.length <= objetivo) return { elegidas: validas, descartadas: rechazadas };

  // 1. Ráfagas: fotos consecutivas casi iguales y cercanas en el tiempo
  const rafagas: FotoMotor[][] = [];
  for (const f of validas) {
    const ultima = rafagas[rafagas.length - 1];
    const prev = ultima?.[ultima.length - 1];
    const cerca = prev && (prev.fecha == null || f.fecha == null || Math.abs(f.fecha - prev.fecha) < 90_000);
    if (ultima && prev && cerca && sonSimilares(prev, f)) ultima.push(f);
    else rafagas.push([f]);
  }
  const representantes: FotoMotor[] = [];
  const reservas: FotoMotor[] = [];
  for (const r of rafagas) {
    const orden = [...r].sort((a, b) => importancia(b) - importancia(a));
    representantes.push(orden[0]!);
    reservas.push(...orden.slice(1));
  }
  let elegidas: FotoMotor[];
  if (representantes.length > objetivo) {
    // 2. Momentos (cortes en saltos de tiempo grandes) con cuota proporcional
    const saltos = saltosNormalizados(representantes);
    const momentos: FotoMotor[][] = [];
    representantes.forEach((f, i) => {
      if (i === 0 || saltos[i]! > 0.45) momentos.push([]);
      momentos[momentos.length - 1]!.push(f);
    });
    const total = representantes.length;
    const cuotas = momentos.map((m) => ({ m, q: (m.length / total) * objetivo }));
    const asignado = cuotas.map((c) => Math.max(1, Math.floor(c.q)));
    let resto = objetivo - asignado.reduce((a, b) => a + b, 0);
    const orden = cuotas.map((c, i) => ({ i, frac: c.q % 1 })).sort((a, b) => b.frac - a.frac);
    for (const o of orden) {
      if (resto <= 0) break;
      asignado[o.i]!++;
      resto--;
    }
    // Si los mínimos pasan del objetivo, recorta en los momentos con más fotos
    while (resto < 0) {
      let k = -1;
      for (let i = 0; i < asignado.length; i++) if (asignado[i]! > 1 && (k < 0 || asignado[i]! > asignado[k]!)) k = i;
      if (k < 0) break;
      asignado[k]!--;
      resto++;
    }
    const set = new Set<FotoMotor>();
    momentos.forEach((m, i) => {
      [...m]
        .sort((a, b) => importancia(b) - importancia(a))
        .slice(0, asignado[i])
        .forEach((f) => set.add(f));
    });
    elegidas = representantes.filter((f) => set.has(f));
  } else {
    elegidas = [...representantes];
    // 3. Faltan fotos: recupera las mejores reservas de las ráfagas
    const extra = [...reservas].sort((a, b) => importancia(b) - importancia(a)).slice(0, objetivo - elegidas.length);
    const set = new Set([...elegidas, ...extra]);
    elegidas = validas.filter((f) => set.has(f));
  }
  const elegidasSet = new Set(elegidas);
  return { elegidas, descartadas: [...validas.filter((f) => !elegidasSet.has(f)), ...rechazadas] };
}
