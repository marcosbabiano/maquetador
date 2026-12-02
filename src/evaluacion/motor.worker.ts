/// <reference lib="webworker" />
import * as Comlink from 'comlink';
import { componerPliego, maquetarAlbum, recomponerPliego } from '@/motor';

const api = { maquetarAlbum, recomponerPliego, componerPliego };
export type ApiMotor = typeof api;
Comlink.expose(api);
