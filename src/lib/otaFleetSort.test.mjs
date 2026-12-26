import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const page = fs.readFileSync('src/pages/OtaReleases.tsx', 'utf8');

function compareOtaFleetRows(a, b) {
  const labelA = (a.deviceName || a.serialNumber || a.deviceId || '').toLowerCase();
  const labelB = (b.deviceName || b.serialNumber || b.deviceId || '').toLowerCase();
  const byLabel = labelA.localeCompare(labelB, undefined, { sensitivity: 'base' });
  if (byLabel !== 0) return byLabel;
  return (a.deviceId || '').localeCompare(b.deviceId || '');
}

test('OTA Releases sorts device rows A to Z by display name', () => {
  assert.match(page, /function compareOtaFleetRows\(/);
  assert.match(page, /Keep table rows fixed while heartbeats refresh fleet data/);
  assert.match(page, /\[\.\.\.rows\]\.sort\(compareOtaFleetRows\)/);
  assert.match(page, /otaDevices\.map\(\(row\) =>/);
  assert.doesNotMatch(page, /otaFleet\.devices\.map\(\(row\) =>/);
});

test('OTA fleet A-Z order stays stable when heartbeat order changes', () => {
  const heartbeatOrder = [
    { deviceId: 'd3', deviceName: 'P6-HD-D3', serialNumber: 'HD3' },
    { deviceId: 'd2', deviceName: 'P6-HD-D2', serialNumber: 'HD2' },
    { deviceId: 'd1', deviceName: 'P6-HD-D1', serialNumber: 'HD1' },
    { deviceId: 'fit', deviceName: 'P6-XT-DEMO-FIT', serialNumber: 'FIT' },
    { deviceId: 'golf', deviceName: 'P6-XT-DEMO-GOLF', serialNumber: 'GOLF' },
  ];
  const laterHeartbeatOrder = [
    heartbeatOrder[4],
    heartbeatOrder[0],
    heartbeatOrder[3],
    heartbeatOrder[2],
    heartbeatOrder[1],
  ];

  const expected = [
    'P6-HD-D1',
    'P6-HD-D2',
    'P6-HD-D3',
    'P6-XT-DEMO-FIT',
    'P6-XT-DEMO-GOLF',
  ];

  assert.deepEqual(
    [...heartbeatOrder].sort(compareOtaFleetRows).map((row) => row.deviceName),
    expected,
  );
  assert.deepEqual(
    [...laterHeartbeatOrder].sort(compareOtaFleetRows).map((row) => row.deviceName),
    expected,
  );
});
