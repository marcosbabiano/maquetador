import { Pantalla } from './evaluacion/Pantalla';
import { useEval } from './evaluacion/estado';

export function App() {
  const carpeta = useEval((s) => s.carpeta);
  return (
    <div className="app">
      <header className="cabecera">
        <div className="marca">
          <h1>
            Marcos Babiano <em>· álbumes</em>
          </h1>
          <span>Maquetador</span>
        </div>
        <span className="fase">Fase 1 · Motor</span>
        <div className="espacio" />
        {carpeta && <span className="ayuda" style={{ margin: 0 }}>Todo se procesa en este ordenador · <kbd>G</kbd> generar · <kbd>R</kbd> variación</span>}
      </header>
      <Pantalla />
    </div>
  );
}
