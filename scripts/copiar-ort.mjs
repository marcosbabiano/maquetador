// Copia el runtime WASM de ONNX a public/ort para la detección de caras.
import { copyFileSync, mkdirSync } from 'node:fs';
const origen = 'node_modules/onnxruntime-web/dist/';
mkdirSync('public/ort', { recursive: true });
for (const f of ['ort-wasm-simd-threaded.wasm', 'ort-wasm-simd-threaded.mjs']) copyFileSync(origen + f, 'public/ort/' + f);
console.log('ONNX Runtime copiado a public/ort');
