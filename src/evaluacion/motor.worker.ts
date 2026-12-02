/// <reference lib="webworker" />
import * as Comlink from 'comlink';
import { maquetarAlbum, recomponerPliego } from '@/motor';

const api = { maquetarAlbum, recomponerPliego };
export type ApiMotor = typeof api;
Comlink.expose(api);
