import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const page = fs.readFileSync('src/pages/ContentSyncing.tsx', 'utf8');
const types = fs.readFileSync('src/types/sync.ts', 'utf8');
const fleetHook = fs.readFileSync('src/hooks/useSyncFleet.ts', 'utf8');

test('Content Syncing distinguishes realizing from playable cached files', () => {
  assert.match(types, /'REALIZING'/);
  assert.match(page, /Processing for playback/);
  assert.match(page, /CACHED means a verified playable file/);
  assert.match(page, /Required media \(playable files \+ weekly prefetch\)/);
  assert.match(page, /header: 'Playable'/);
  assert.match(fleetHook, /downloadStatus === 'REALIZING'/);
});

test('Recent Failures uses returned titles and a short-id fallback', () => {
  assert.match(page, /function failureTitle\(/);
  assert.match(page, /Media \$\{shortId\}/);
  assert.doesNotMatch(page, /Unknown title/);
});

test('realizing progress stays below complete until the file is playable', () => {
  assert.match(page, /row\.downloadStatus === 'REALIZING'/);
  assert.match(page, /Math\.min\(99, pct\)/);
  assert.match(page, /label="Playable"/);
});
