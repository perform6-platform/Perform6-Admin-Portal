const MAX_SAMPLE_AGE_MS = 30_000;
const CORRECTION_MS = 8_000;

/** Keep the picture this far behind the device so the browser can read ahead. */
export const PREVIEW_RUNWAY_SEC = 8;

/** Match the deployed player policy, including older builds with no loop field. */
export function shouldLoopPreview({ isHd, isXt, isBluefin, slot, touchState, sameMedia }) {
  if (isHd || (isXt && isBluefin)) return true;
  if (!isXt) return false;
  if (touchState === 'MENU' || touchState === 'MODAL') {
    // In a menu the LED retains its default, even when a selection modal is open.
    return true;
  }
  if (!sameMedia) return false;
  return ['touch-default', 'start-here', 'phase1', 'phase2'].includes(slot);
}

export function positionInClip(seconds, duration, loop) {
  const position = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  if (!(duration > 0) || !Number.isFinite(duration)) return position;
  return loop ? position % duration : Math.min(position, duration);
}

/** Video element start point. The seekbar stays on the device clock. */
export function previewPlayhead(deviceSeconds, duration, loop) {
  const seconds = Number.isFinite(deviceSeconds) ? deviceSeconds : 0;
  const lagged = seconds - PREVIEW_RUNWAY_SEC;
  if (!(duration > 0) || !Number.isFinite(duration)) return Math.max(0, lagged);
  if (!loop) return Math.min(Math.max(0, lagged), duration);
  return ((lagged % duration) + duration) % duration;
}

/** Compare phases across the loop boundary without making a full lap correction. */
export function previewDrift(target, actual, duration, loop) {
  const delta = target - actual;
  if (!loop || !(duration > 0) || !Number.isFinite(duration)) return delta;
  return delta - Math.round(delta / duration) * duration;
}

export function readPreviewClock(clock, now) {
  if (!clock) return 0;
  const elapsed = clock.playing ? Math.max(0, now - clock.anchorAt) : 0;
  return positionInClip(
    clock.anchor + elapsed / 1000 + clock.correction * Math.min(elapsed / CORRECTION_MS, 1),
    clock.duration,
    clock.loop,
  );
}

/**
 * Anchor to device samples, not the browser decoder. Move between reports on a
 * monotonic clock and absorb timing differences gradually across a poll interval.
 */
export function reconcilePreviewClock(previous, sample, now, wallNow) {
  const { key, positionMs, duration, loop, playing, fresh, ended, sampledAt } = sample;
  const timestamp = Date.parse(sampledAt ?? '');
  const age = Number.isFinite(timestamp)
    ? Math.max(0, Math.min(MAX_SAMPLE_AGE_MS, wallNow - timestamp))
    : 0;
  const sameMedia = previous?.key === key;
  if (!fresh && sameMedia && !previous.playing && !previous.fresh) return previous;
  const advancing = fresh && playing && !ended;
  const previousPosition = sameMedia ? readPreviewClock(previous, now) : 0;
  const target = ended && !loop && duration != null
    ? duration
    : positionInClip(positionMs / 1000 + (advancing ? age / 1000 : 0), duration, loop);
  const sampleKey = `${timestamp}|${positionMs}|${duration}|${loop}|${advancing}|${fresh}|${ended}`;
  if (sameMedia && previous.sampleKey === sampleKey) return previous;

  const smooth = sameMedia && advancing && previous.playing &&
    previous.duration === duration && previous.loop === loop;
  return {
    key, sampleKey, duration, loop, fresh, playing: advancing, anchorAt: now,
    anchor: !fresh && sameMedia ? previousPosition : smooth ? previousPosition : target,
    correction: smooth
      ? Math.max(-2, Math.min(2, previewDrift(target, previousPosition, duration, loop)))
      : 0,
  };
}

/**
 * Kept for tests. The preview player stays at 1x so remote MP4 read-ahead can
 * fill; changing rate is what stalled the browser copy.
 */
export function previewPlaybackRate(drift) {
  if (!Number.isFinite(drift) || Math.abs(drift) <= 0.4) return 1;
  return 1 + Math.sign(drift) * Math.min(6, Math.ceil(Math.abs(drift) * 2)) / 100;
}

/** Rare seek after a stall: only a large gap that is already in the buffer. */
export function canRealignAfterBuffering(target, actual, duration, loop, buffered) {
  if (!Number.isFinite(target) || !Number.isFinite(actual)) return false;
  if (Math.abs(previewDrift(target, actual, duration, loop)) < 10) return false;
  const end = duration != null ? Math.min(target + 1, duration) : target + 1;
  if (end <= target) return false;
  for (let i = 0; i < buffered.length; i++) {
    if (buffered.start(i) <= target && buffered.end(i) >= end) return true;
  }
  return false;
}
