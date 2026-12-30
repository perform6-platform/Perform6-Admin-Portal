import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = fs.readFileSync('src/lib/facilityLocation.ts', 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { formatScheduleTimeZoneLabel } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

test('London keeps the IANA value and shows a year-round GMT/BST label', () => {
  assert.equal(formatScheduleTimeZoneLabel('Europe/London'), 'Europe/London (GMT/BST)');
  assert.match(source, /label: formatScheduleTimeZoneLabel\(value\)/);
});

test('US labels stay generic and stored values stay IANA names', () => {
  assert.equal(formatScheduleTimeZoneLabel('America/New_York'), 'America/New_York (ET)');
});

test('international zones outside the abbreviation map retain their IANA name', () => {
  assert.match(formatScheduleTimeZoneLabel('Asia/Kathmandu'), /^Asia\/Kathmandu \(.+\)$/);
});
