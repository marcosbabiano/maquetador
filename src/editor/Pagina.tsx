import { useEffect, useState } from 'react';
import { navegar } from '@/ruta';
import { descargarNube, guardarLocal } from './almacen';
import { Editor } from './Editor';
import { useEditor } from './estado';

export function PaginaEditor({ id }: { id: string }) {
  const proyecto = useEditor((s) => s.proyecto);
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'no'>('cargando');
  useEffect(() => {
    let vivo = true;
    void (async () => {
      if (useEditor.getState().proyecto?.id === id) return setEstado('listo');
      let ok = await useEditor.getState().abrir(id);
      if (!ok) {
        try {
          const p = await descargarNube(id);
          await guardarLocal(p);
          ok = await useEditor.getState().abrir(id);
        } catch {
          ok = false;
        }
      }
      if (vivo) setEstado(ok ? 'listo' : 'no');
    })();
    return () => {
      vivo = false;
    };
  }, [id]);
  if (estado === 'no')
    return (
      <div className="rc-error">
        <h1>Proyecto no encontrado</h1>
        <button className="boton" onClick={() => navegar('/')}>Volver a proyectos</button>
      </div>
    );
  if (estado === 'cargando' || !proyecto) return <div className="rc-error"><div className="girando" /></div>;
  return <Editor />;
}
