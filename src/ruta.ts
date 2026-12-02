/** Enrutado mínimo por history API (sin dependencias). */
import { useSyncExternalStore } from 'react';

const oyentes = new Set<() => void>();
window.addEventListener('popstate', () => oyentes.forEach((f) => f()));

export function navegar(ruta: string, reemplazar = false) {
  if (reemplazar) history.replaceState(null, '', ruta);
  else history.pushState(null, '', ruta);
  oyentes.forEach((f) => f());
  window.scrollTo(0, 0);
}

export function useRuta(): string {
  return useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    () => location.pathname,
  );
}
