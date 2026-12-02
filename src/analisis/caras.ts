/**
 * Detección de caras local con YuNet (OpenCV Zoo, licencia MIT) sobre ONNX Runtime Web.
 * Se ejecuta dentro de los workers de análisis; las imágenes nunca salen del navegador.
 */
import * as ort from 'onnxruntime-web/wasm';
import type { Cara } from '@/motor';

const LADO = 640;
const UMBRAL = 0.62;
let sesion: Promise<ort.InferenceSession> | null = null;

function obtenerSesion(base: string): Promise<ort.InferenceSession> {
  if (!sesion) {
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = `${base}ort/`;
    sesion = ort.InferenceSession.create(`${base}modelos/yunet_2023mar.onnx`, { executionProviders: ['wasm'] });
  }
  return sesion;
}

interface Deteccion {
  s: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

function iou(a: Deteccion, b: Deteccion): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return i / (a.w * a.h + b.w * b.h - i);
}

/** Detecta caras en un bitmap; devuelve cajas normalizadas sobre la imagen. */
export async function detectarCaras(bitmap: ImageBitmap, base: string): Promise<Cara[]> {
  const s = LADO / Math.max(bitmap.width, bitmap.height);
  const nw = Math.round(bitmap.width * s);
  const nh = Math.round(bitmap.height * s);
  const lienzo = new OffscreenCanvas(LADO, LADO);
  const ctx = lienzo.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, LADO, LADO);
  ctx.drawImage(bitmap, 0, 0, nw, nh);
  const { data } = ctx.getImageData(0, 0, LADO, LADO);
  const area = LADO * LADO;
  const tensor = new Float32Array(3 * area);
  // NCHW en BGR, valores 0..255 (lo que espera YuNet)
  for (let i = 0, p = 0; i < area; i++, p += 4) {
    tensor[i] = data[p + 2]!;
    tensor[area + i] = data[p + 1]!;
    tensor[2 * area + i] = data[p]!;
  }
  const ses = await obtenerSesion(base);
  const salida = await ses.run({ input: new ort.Tensor('float32', tensor, [1, 3, LADO, LADO]) });
  const dets: Deteccion[] = [];
  for (const paso of [8, 16, 32]) {
    const cols = LADO / paso;
    const cls = salida[`cls_${paso}`]!.data as Float32Array;
    const obj = salida[`obj_${paso}`]!.data as Float32Array;
    const bb = salida[`bbox_${paso}`]!.data as Float32Array;
    for (let i = 0; i < cls.length; i++) {
      const c = Math.min(1, Math.max(0, cls[i]!));
      const o = Math.min(1, Math.max(0, obj[i]!));
      const sc = Math.sqrt(c * o);
      if (sc < UMBRAL) continue;
      const fila = Math.floor(i / cols);
      const col = i % cols;
      const cx = (col + bb[i * 4]!) * paso;
      const cy = (fila + bb[i * 4 + 1]!) * paso;
      const w = Math.exp(bb[i * 4 + 2]!) * paso;
      const h = Math.exp(bb[i * 4 + 3]!) * paso;
      dets.push({ s: sc, x: cx - w / 2, y: cy - h / 2, w, h });
    }
  }
  dets.sort((a, b) => b.s - a.s);
  const finales: Deteccion[] = [];
  for (const d of dets) if (finales.every((k) => iou(d, k) < 0.3)) finales.push(d);
  return finales.map((d) => {
    const x = Math.max(0, d.x / nw);
    const y = Math.max(0, d.y / nh);
    return {
      x,
      y,
      w: Math.min(1 - x, d.w / nw),
      h: Math.min(1 - y, d.h / nh),
      confianza: Math.round(d.s * 1000) / 1000,
    };
  });
}
