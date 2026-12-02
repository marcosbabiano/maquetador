import { lazy, Suspense, useEffect, useState } from 'react';
import { navegar, useRuta } from './ruta';

const Inicio = lazy(() => import('./proyectos/Inicio').then((m) => ({ default: m.Inicio })));
const PaginaEditor = lazy(() => import('./editor/Pagina').then((m) => ({ default: m.PaginaEditor })));
const RevisionCliente = lazy(() => import('./revision/Cliente').then((m) => ({ default: m.RevisionCliente })));
const BancoMotor = lazy(() => import('./evaluacion/Banco').then((m) => ({ default: m.BancoMotor })));

function Cargando() {
  return (
    <div className="rc-error">
      <div className="girando" />
    </div>
  );
}

export function App() {
  const ruta = useRuta();
  const [, refrescar] = useState(0);
  useEffect(() => {
    // Clave de pruebas automáticas: ?clave-pruebas=… se guarda en este navegador y se quita de la URL
    const u = new URL(location.href);
    const k = u.searchParams.get('clave-pruebas');
    if (k) {
      try {
        localStorage.setItem('albumes.clavePruebas', k);
      } catch {
        /* ignorado */
      }
      u.searchParams.delete('clave-pruebas');
      navegar(u.pathname + u.search, true);
      refrescar((n) => n + 1);
    }
  }, []);
  let pagina: React.ReactNode;
  const r = ruta.match(/^\/r\/([A-Za-z0-9_-]{20,})\/?$/);
  const p = ruta.match(/^\/p\/([A-Za-z0-9-]+)\/?$/);
  if (r) pagina = <RevisionCliente token={r[1]!} />;
  else if (p) pagina = <PaginaEditor id={p[1]!} />;
  else if (ruta.startsWith('/motor')) pagina = <BancoMotor />;
  else pagina = <Inicio />;
  return <Suspense fallback={<Cargando />}>{pagina}</Suspense>;
}
