import type { MixStateV1, TempoMap, TrackSlot } from '@stemroom/shared';

export type ChannelId = TrackSlot | 'CLICK' | 'COUNT';
export type EngineState = 'idle' | 'loading' | 'ready' | 'counting' | 'playing' | 'paused' | 'error';

export type LoadInput = {
  durationSec: number;
  tempoMap: TempoMap;
  tempoOffsetSec: number;
  tracks: { slot: TrackSlot; objectKey: string; url: string; channels: 1 | 2; durationSec: number; bytes: number }[];
  lightMode?: boolean;
  inPieces?: boolean; // EN-21: ready as soon as the audio at the playhead is there
  startSec?: number; // the playhead, with inPieces
};

export type ChannelParams = { gainDb: number | null; pan: number; mute: boolean; solo: boolean };

// Shared buffer, updated in place on each read.
export type MasterAnalysis = {
  spectrum: Uint8Array<ArrayBuffer>;
  binHz: number;
};

export interface Engine {
  load(input: LoadInput): Promise<void>;
  unload(): void;
  play(): Promise<void>;
  pause(): void;
  stop(): void;
  seek(sec: number): void;
  getPosition(): number; // song seconds
  getState(): EngineState;
  isLoaded(sec: number, aheadSec: number): boolean; // EN-21
  isWaiting(): boolean; // EN-21: 'playing', but the audio at the playhead is not there yet
  setLoop(region: { startSec: number; endSec: number } | null): void;
  setLoopEnabled(on: boolean): void;
  setChannel(id: ChannelId, p: Partial<ChannelParams>): void;
  setMaster(gainDb: number): void;
  setClickOptions(p: { accentsOnly?: boolean; tempoOffsetSec?: number }): void;
  setCountIn(p: { enabled?: boolean; bars?: 1 | 2 }): void;
  applyMix(state: MixStateV1): void;
  getMasterAnalysis(): MasterAnalysis | null;
  getLevels(): Partial<Record<ChannelId, number>>; // peak 0..1 since the last call
  renderMix(o: {
    includeClick: boolean;
    range?: { startSec: number; endSec: number };
    signal?: AbortSignal;
    onProgress?: (f: number) => void;
  }): Promise<Blob>;
  on(e: 'state' | 'loadprogress' | 'trackready' | 'ended' | 'error', cb: (payload: unknown) => void): () => void;
}

export { createEngine } from './engine.ts';
export { bestLag, dbToGain, estimateDecodedBytes, gates } from './pure.ts';
export { loadAudioBytes } from './cache.ts';
export { loadTimes, mark } from './marks.ts';
