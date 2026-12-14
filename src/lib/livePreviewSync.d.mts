export interface PreviewSample {
  key: string;
  positionMs: number;
  duration: number | null;
  loop: boolean;
  playing: boolean;
  fresh: boolean;
  ended: boolean;
  sampledAt?: string | null;
}

export interface PreviewClock {
  key: string;
  sampleKey: string;
  duration: number | null;
  loop: boolean;
  fresh: boolean;
  playing: boolean;
  anchorAt: number;
  anchor: number;
  correction: number;
}

export function shouldLoopPreview(policy: {
  isHd: boolean;
  isXt: boolean;
  isBluefin: boolean;
  slot?: string | null;
  touchState?: string | null;
  sameMedia: boolean;
}): boolean;
export const PREVIEW_RUNWAY_SEC: number;
export function positionInClip(seconds: number, duration: number | null, loop: boolean): number;
/** Picture position, 8s behind the device so the next range can download. */
export function previewPlayhead(deviceSeconds: number, duration: number | null, loop: boolean): number;
export function previewDrift(target: number, actual: number, duration: number | null, loop: boolean): number;
export function readPreviewClock(clock: PreviewClock | null, now: number): number;
export function reconcilePreviewClock(
  previous: PreviewClock | null,
  sample: PreviewSample,
  now: number,
  wallNow: number,
): PreviewClock;
/** Not applied to the player. Playback stays at 1x. */
export function previewPlaybackRate(drift: number): number;
/** True only when drift is at least 10s and `target` is already buffered. */
export function canRealignAfterBuffering(
  target: number,
  actual: number,
  duration: number | null,
  loop: boolean,
  buffered: TimeRanges,
): boolean;
