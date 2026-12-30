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
  assert.match(page, /header: 'Progress'/);
  assert.match(page, /\$\{row\.cachedCount\}\/\$\{row\.expectedCount\} playable · \$\{readiness\}%/);
  assert.match(fleetHook, /downloadStatus === 'REALIZING'/);
});

test('Recent Failures uses returned titles and a short-id fallback', () => {
  assert.match(page, /function failureTitle\(/);
  assert.match(page, /Media \$\{shortId\}/);
  assert.doesNotMatch(page, /Unknown title/);
});

test('transfer and playback preparation use separate signals', () => {
  assert.match(page, /header: 'Playback readiness'/);
  assert.match(page, /100% · Downloaded/);
  assert.match(page, /aria-label="Preparing for playback"/);
  assert.match(page, /100% · Playable/);
  assert.match(page, /Overall playback readiness/);
  assert.match(page, /downloadPercent\(String\(device\.cachedCount\), String\(device\.expectedCount\)\)/);
  assert.match(page, /downloadedFiles\}\/\{device\.expectedCount\} downloaded/);
  assert.doesNotMatch(page, /Math\.min\(99/);
});
