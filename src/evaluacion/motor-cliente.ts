import * as Comlink from 'comlink';
import type { ApiMotor } from './motor.worker';

let api: Comlink.Remote<ApiMotor> | null = null;

export function motor(): Comlink.Remote<ApiMotor> {
  if (!api) {
    const w = new Worker(new URL('./motor.worker.ts', import.meta.url), { type: 'module' });
    api = Comlink.wrap<ApiMotor>(w);
  }
  return api;
}
