import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canRealignAfterBuffering,
  positionInClip,
  previewDrift,
  previewPlayhead,
  previewPlaybackRate,
  readPreviewClock,
  reconcilePreviewClock,
  shouldLoopPreview,
} from './livePreviewSync.mjs';

const wall = Date.parse('2026-12-13T20:59:45.561Z');
const sample = (overrides = {}) => ({
  key: 'SCREEN_1|asset|request',
  positionMs: 42_000,
  duration: 300,
  loop: true,
  playing: true,
  fresh: true,
  ended: false,
  sampledAt: new Date(wall).toISOString(),
  ...overrides,
});
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.0001, `${a} should equal ${b}`);

test('loops HD226, Bluefin, and XT LED default/timed programs, but not Full Program', () => {
  const native = { isXt: true, isHd: false, isBluefin: false, sameMedia: true, touchState: 'PLAYING' };
  assert.equal(shouldLoopPreview({ ...native, isHd: true, isXt: false }), true);
  assert.equal(shouldLoopPreview({ ...native, isBluefin: true, slot: 'full-program' }), true);
  assert.equal(shouldLoopPreview({ ...native, touchState: 'MENU' }), true);
  assert.equal(shouldLoopPreview({ ...native, touchState: 'MODAL', slot: 'full-program' }), true);
  for (const slot of ['touch-default', 'start-here', 'phase1', 'phase2']) {
    assert.equal(shouldLoopPreview({ ...native, slot }), true);
  }
  assert.equal(shouldLoopPreview({ ...native, slot: 'full-program' }), false);
  assert.equal(shouldLoopPreview({ ...native, slot: 'phase1', sameMedia: false }), false);
  assert.equal(shouldLoopPreview({ ...native, isXt: false, slot: 'phase1' }), false);
});

test('starts at the device phase and wraps legacy elapsed position only for loops', () => {
  const clock = reconcilePreviewClock(null, sample({
    positionMs: 46_738_966,
    sampledAt: '2026-12-13T20:59:39.491Z',
  }), 100, wall);
  near(readPreviewClock(clock, 100), 245.036);
  near(readPreviewClock(clock, 56_100), 1.036);
  assert.equal(positionInClip(46_738.966, 300, false), 300);
});

test('8-second refresh corrects clock gradually without a discontinuity', () => {
  const first = reconcilePreviewClock(null, sample(), 0, wall);
  const later = sample({ positionMs: 51_000, sampledAt: new Date(wall + 8_000).toISOString() });
  const next = reconcilePreviewClock(first, later, 8_000, wall + 8_000);
  near(readPreviewClock(first, 8_000), 50);
  near(readPreviewClock(next, 8_000), 50);
  near(readPreviewClock(next, 12_000), 54.5);
  near(readPreviewClock(next, 16_000), 59);
  assert.equal(reconcilePreviewClock(next, later, 16_000, wall + 16_000), next);
});

test('drift correction uses the nearby phase when polls straddle a loop boundary', () => {
  const first = reconcilePreviewClock(null, sample({ positionMs: 291_500 }), 0, wall);
  const next = reconcilePreviewClock(first, sample({
    positionMs: 500,
    sampledAt: new Date(wall + 8_000).toISOString(),
  }), 8_000, wall + 8_000);
  near(readPreviewClock(next, 8_000), 299.5);
  near(next.correction, 1);
  near(readPreviewClock(next, 9_000), 0.625);
});

test('pause uses the device position, resume uses the next sample, and stale reports freeze', () => {
  const first = reconcilePreviewClock(null, sample(), 0, wall);
  const paused = reconcilePreviewClock(first, sample({
    positionMs: 45_000, playing: false,
  }), 5_000, wall + 5_000);
  near(readPreviewClock(paused, 30_000), 45);
  const resumed = reconcilePreviewClock(paused, sample({
    positionMs: 46_000, sampledAt: new Date(wall + 30_000).toISOString(),
  }), 30_000, wall + 30_000);
  near(readPreviewClock(resumed, 32_000), 48);
  const lastSample = sample({ positionMs: 46_000, fresh: false });
  const stale = reconcilePreviewClock(resumed, lastSample, 33_000, wall + 33_000);
  near(readPreviewClock(stale, 50_000), 46);
  assert.equal(reconcilePreviewClock(stale, lastSample, 50_000, wall + 50_000), stale);
  const freshAgain = reconcilePreviewClock(stale, sample({
    positionMs: 60_000, sampledAt: new Date(wall + 50_000).toISOString(),
  }), 50_000, wall + 50_000);
  near(readPreviewClock(freshAgain, 52_000), 62);
});

test('a Full Program stops at its duration and a new request starts at its own position', () => {
  const first = reconcilePreviewClock(null, sample({ positionMs: 299_000, loop: false }), 0, wall);
  near(readPreviewClock(first, 9_000), 300);
  const ended = reconcilePreviewClock(first, sample({ loop: false, ended: true }), 9_000, wall);
  near(readPreviewClock(ended, 20_000), 300);
  const next = reconcilePreviewClock(ended, sample({ key: 'next', positionMs: 1_000 }), 20_000, wall);
  near(readPreviewClock(next, 20_000), 1);
});

test('rate correction has a dead band and a bounded rate, including across a loop', () => {
  near(previewDrift(0.2, 299.9, 300, true), 0.3);
  assert.equal(previewPlaybackRate(previewDrift(0.2, 299.9, 300, true)), 1);
  near(previewPlaybackRate(10), 1.06);
  near(previewPlaybackRate(-10), 0.94);
});

test('the picture starts 8 seconds behind the device clock', () => {
  near(previewPlayhead(215, 300, true), 207);
  near(previewPlayhead(3, 300, true), 295);
  near(previewPlayhead(5, 300, false), 0);
  near(previewPlayhead(215, 300, false), 207);
});

test('stall recovery seeks only a large gap that is already buffered', () => {
  const buffered = { length: 1, start: () => 10, end: () => 40 };
  assert.equal(canRealignAfterBuffering(24, 12, 300, true, buffered), true);
  assert.equal(canRealignAfterBuffering(20, 12, 300, true, buffered), false);
  assert.equal(canRealignAfterBuffering(40, 20, 300, true, buffered), false);
  assert.equal(canRealignAfterBuffering(0, 298, 300, true, buffered), false);
});
