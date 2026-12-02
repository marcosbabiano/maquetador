/**
 * Prueba de extremo a extremo con capturas: carga una carpeta de fotos en la
 * pantalla de evaluación, espera al álbum y fotografía los estados principales.
 *
 * Uso: node scripts/capturas.cjs <url> <carpeta-fotos> <carpeta-salida>
 */
const { chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');

(async () => {
  const [url, carpeta, salida] = process.argv.slice(2);
  fs.mkdirSync(salida, { recursive: true });
  // Para URLs remotas se usa el proxy de salida si existe
  const remoto = !/localhost|127\.0\.0\.1/.test(url);
  const proxy = remoto && process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined;
  const navegador = await chromium.launch(proxy ? { proxy } : {});
  const pagina = await navegador.newPage({ viewport: { width: 1512, height: 945 }, deviceScaleFactor: 2, ignoreHTTPSErrors: false });
  const errores = [];
  pagina.on('pageerror', (e) => errores.push(String(e)));
  pagina.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
  const foto = (n) => pagina.screenshot({ path: path.join(salida, n) });

  await pagina.goto(url);
  await pagina.waitForTimeout(1200);
  await foto('01-bienvenida.png');

  const t0 = Date.now();
  await pagina.setInputFiles('[data-prueba="entrada-carpeta"]', carpeta);
  await pagina.waitForTimeout(1500);
  await foto('02-analizando.png');
  await pagina.waitForSelector('[data-prueba="pliego"]', { timeout: 240000 });
  console.log(`Álbum listo en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await pagina.waitForTimeout(1800);
  await foto('03-album.png');

  // Superposiciones de caras y pliegue
  await pagina.getByRole('button', { name: 'Caras' }).click();
  await pagina.waitForTimeout(400);
  await foto('04-caras.png');

  // Detalle de un pliego
  await pagina.locator('[data-prueba="pliego"]').nth(2).click();
  await pagina.waitForTimeout(1200);
  await foto('05-detalle.png');
  await pagina.keyboard.press('2');
  await pagina.waitForTimeout(700);
  await foto('06-alternativa.png');
  await pagina.keyboard.press('Escape');
  await pagina.waitForTimeout(500);

  // Estilo a sangre
  await pagina.getByRole('button', { name: 'A sangre' }).click();
  await pagina.getByRole('button', { name: /Aplicar cambios/ }).click();
  await pagina.waitForTimeout(3500);
  await foto('07-sangre.png');

  console.log(errores.length ? `Errores en consola:\n${errores.join('\n')}` : 'Sin errores en consola');
  await navegador.close();
})();
