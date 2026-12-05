/// <reference lib="dom" />
import type {Bar, PcmPatch, PatchDefinition} from './performance.mjs';
export * from './performance.mjs';
export interface SoundOptions {
  destination?: AudioNode;
  patches?: readonly PatchDefinition[] | Readonly<Record<string, PcmPatch | PatchDefinition>>;
}
export interface InstrumentDiagnostics {
  workerZones: number; fallbackZones: number; cacheMiB: number; activeSources: number;
  tapeHeads: number; guitarAmps: number; chokeGroups: number; droneVoices: number; droneOscillators: number;
  droneRoom: number; environmentBuffers: number; environmentVoices: number; grainHeads: number;
}
export interface SoundEngine {
  prepare(bars: Bar[], waitMs?: number, opening?: boolean): Promise<void>;
  bar(bar: Bar, start: number): void;
  volume(level: number): void;
  diagnostics(): InstrumentDiagnostics;
  close(): void;
}
export function createInstrument(context: BaseAudioContext, options?: SoundOptions): SoundEngine;
export function makeInstrument(context: BaseAudioContext, destination?: AudioNode): SoundEngine;
export * from './transport.mjs';
