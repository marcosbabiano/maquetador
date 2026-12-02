import { navegar } from '@/ruta';
import { Pantalla } from './Pantalla';
import { useEval } from './estado';

export function BancoMotor() {
  const carpeta = useEval((s) => s.carpeta);
  return (
    <div className="app">
      <header className="cabecera">
        <div className="marca">
          <h1 style={{ cursor: 'pointer' }} onClick={() => navegar('/')}>
            Marcos Babiano <em>· álbumes</em>
          </h1>
          <span>Banco del motor</span>
        </div>
        <div className="espacio" />
        {carpeta && <span className="ayuda" style={{ margin: 0 }}>Todo se procesa en este ordenador · <kbd>G</kbd> generar · <kbd>R</kbd> variación</span>}
        <button className="boton fantasma" onClick={() => navegar('/')}>Proyectos</button>
      </header>
      <Pantalla />
    </div>
  );
}
