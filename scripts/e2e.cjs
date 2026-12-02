/**
 * Prueba de extremo a extremo del flujo completo con capturas:
 * proyecto → importar → maquetar → editar → enviar a revisión → cliente (móvil) → comentar → aprobar.
 *
 * Uso: CLAVE_PRUEBAS=… node scripts/e2e.cjs <url> <carpeta-fotos> <carpeta-salida>
 */
const { chromium, devices } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');

(async () => {
  const [url, carpeta, salida] = process.argv.slice(2);
  const clave = process.env.CLAVE_PRUEBAS;
  fs.mkdirSync(salida, { recursive: true });
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined;
  const nav = await chromium.launch(proxy ? { proxy } : {});
  const ctx = await nav.newContext({ viewport: { width: 1512, height: 945 }, deviceScaleFactor: 2 });
  const pg = await ctx.newPage();
  const errores = [];
  pg.on('pageerror', (e) => errores.push(`[estudio] ${e}`));
  pg.on('console', (m) => m.type() === 'error' && errores.push(`[estudio] ${m.text()}`));
  const foto = (p, n) => p.screenshot({ path: path.join(salida, n) });
  const paso = (t) => console.log(`· ${t}`);

  await pg.goto(`${url}/?clave-pruebas=${encodeURIComponent(clave ?? '')}`);
  await pg.waitForTimeout(1500);
  await foto(pg, '01-inicio.png');

  paso('Nuevo proyecto');
  await pg.click('[data-prueba="nuevo-proyecto"]');
  await pg.fill('[data-prueba="titulo-nuevo"]', 'Sesión de prueba');
  await pg.waitForTimeout(400);
  await foto(pg, '02-nuevo-proyecto.png');
  await pg.click('[data-prueba="crear-proyecto"]');
  await pg.waitForSelector('[data-prueba="entrada-carpeta"]', { state: 'attached' });

  paso('Importar fotos');
  const t0 = Date.now();
  await pg.setInputFiles('[data-prueba="entrada-carpeta"]', carpeta);
  await pg.waitForFunction(() => document.querySelectorAll('[data-prueba="miniatura"]').length >= 100, null, { timeout: 240000 });
  await pg.waitForFunction(() => !document.body.innerText.includes('Analizando'), null, { timeout: 240000 });
  console.log(`  importadas en ${((Date.now() - t0) / 1000).toFixed(1)} s`);

  paso('Maquetar');
  await pg.click('[data-prueba="abrir-maquetar"]');
  await pg.waitForTimeout(500);
  await foto(pg, '03-maquetar.png');
  await pg.click('[data-prueba="maquetar-ir"]');
  await pg.waitForSelector('[data-prueba="tira"]', { timeout: 120000 });
  await pg.waitForTimeout(1500);
  await foto(pg, '04-editor.png');

  paso('Editar: reencuadrar, zoom, soltar foto, alternativas');
  const hueco = pg.locator('[data-prueba="hueco"]').first();
  const caja = await hueco.boundingBox();
  await pg.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2);
  await pg.mouse.down();
  await pg.mouse.move(caja.x + caja.width / 2 + 40, caja.y + caja.height / 2 + 10, { steps: 8 });
  await pg.mouse.up();
  await pg.mouse.wheel(0, -300);
  await pg.waitForTimeout(400);
  await foto(pg, '05-seleccion-inspector.png');
  // Soltar una foto sin usar sobre el segundo hueco
  await pg.locator('[data-prueba="miniatura"]').nth(5).dragTo(pg.locator('[data-prueba="hueco"]').nth(1));
  await pg.waitForTimeout(500);
  await pg.keyboard.press('Escape');
  await pg.keyboard.press('a');
  await pg.waitForSelector('[data-prueba="alternativa"]', { timeout: 30000 });
  await pg.waitForTimeout(600);
  await foto(pg, '06-alternativas.png');
  await pg.locator('[data-prueba="alternativa"]').nth(1).click();
  await pg.waitForTimeout(400);
  await pg.keyboard.press('t');
  await pg.waitForTimeout(400);
  await foto(pg, '07-texto.png');
  await pg.keyboard.press('Escape');
  await pg.keyboard.press('g');
  await pg.waitForTimeout(800);
  await foto(pg, '08-vista-general.png');
  await pg.keyboard.press('g');
  await pg.waitForTimeout(400);
  await pg.keyboard.press('Control+z');
  await pg.waitForTimeout(300);
  const guardado = await pg.locator('[data-prueba="guardado"]').innerText();
  console.log(`  indicador: ${guardado}`);

  paso('Enviar a revisión');
  await pg.click('[data-prueba="abrir-revision"]');
  await pg.click('[data-prueba="enviar-revision"]');
  await pg.waitForSelector('[data-prueba="enlace-revision"]', { timeout: 180000 });
  await pg.waitForTimeout(800);
  await foto(pg, '09-revision-enviada.png');
  const enlace = await pg.inputValue('[data-prueba="enlace-revision"]');
  console.log(`  enlace generado (${enlace.length} caracteres)`);

  paso('Cliente en móvil');
  const movil = await nav.newContext({ ...devices['iPhone 14 Pro'] });
  const cl = await movil.newPage();
  cl.on('pageerror', (e) => errores.push(`[cliente] ${e}`));
  cl.on('console', (m) => m.type() === 'error' && errores.push(`[cliente] ${m.text()}`));
  await cl.goto(enlace);
  await cl.waitForSelector('[data-prueba="libro"]', { timeout: 60000 });
  await cl.waitForTimeout(2000);
  await foto(cl, '10-cliente-movil.png');
  await cl.locator('.rc-navegacion button').nth(1).click();
  await cl.waitForTimeout(330);
  await foto(cl, '11-paso-pagina.png');
  await cl.waitForTimeout(800);
  await cl.click('[data-prueba="marcar"]');
  const libro = await cl.locator('[data-prueba="libro"]').boundingBox();
  await cl.mouse.click(libro.x + libro.width * 0.3, libro.y + libro.height * 0.4);
  await cl.fill('[data-prueba="texto-comentario"]', '¿Podemos cambiar esta foto por otra en la que salga sonriendo?');
  await cl.fill('.campo-nombre', 'Cliente de prueba');
  await cl.click('[data-prueba="enviar-comentario"]');
  await cl.waitForSelector('.chincheta', { timeout: 30000 });
  await cl.click('[data-prueba="aprobar-pliego"]');
  await cl.waitForTimeout(1500);
  await cl.locator('.chincheta').first().scrollIntoViewIfNeeded();
  await foto(cl, '12-comentario.png');
  await cl.click('[data-prueba="aprobar-final"]');
  await cl.click('[data-prueba="confirmar-final"]');
  await cl.waitForSelector('.aprobado-final', { timeout: 30000 });
  await cl.evaluate(() => window.scrollTo(0, 0));
  await cl.waitForTimeout(500);
  await foto(cl, '13-aprobado.png');

  paso('Estudio ve comentarios y aprobación');
  await pg.click('.cajon .boton.icono');
  await pg.waitForTimeout(500);
  await pg.click('[data-prueba="abrir-revision"]');
  await pg.waitForSelector('.cajon .comentario', { timeout: 30000 });
  await pg.waitForTimeout(800);
  await foto(pg, '14-estudio-comentarios.png');

  console.log(errores.length ? `Errores:\n${errores.join('\n')}` : 'Sin errores en consola');
  await nav.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
