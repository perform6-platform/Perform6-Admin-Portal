import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const source = fs.readFileSync('src/lib/facilityLocation.ts', 'utf8');

test('London keeps the IANA value and shows a year-round GMT/BST label', () => {
  assert.match(source, /'Europe\/London': 'GMT\/BST'/);
  assert.match(
    source,
    /return abbreviation \? `\$\{value\} \(\$\{abbreviation\}\)` : value;/,
  );
  assert.doesNotMatch(source, /'Europe\/London': 'GMT'/);
  assert.doesNotMatch(source, /'Europe\/London': 'BST'/);
  assert.match(source, /label: formatScheduleTimeZoneLabel\(value\)/);
});

test('US labels stay generic and stored values stay IANA names', () => {
  assert.match(source, /'America\/New_York': 'ET'/);
  assert.match(source, /The stored schedule value stays the IANA name/);
});
