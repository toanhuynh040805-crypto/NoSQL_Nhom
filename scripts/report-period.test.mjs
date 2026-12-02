import assert from 'node:assert/strict';
import test from 'node:test';
import { selectSalesPeriod, csvCell, csvRow, localToday } from '../backend/src/services/salesReports.js';

test('report defaults to today's date in Vietnam timezone, not UTC', () => {
  const now = new Date('2026-12-01T18:30:00.000Z');
  assert.equal(localToday(now), '2026-12-02');
  const range = selectSalesPeriod({}, now);
  assert.equal(range.period, 'day');
  assert.equal(range.from.toISOString(), '2026-12-01T17:00:00.000Z');
  assert.equal(range.to.toISOString(), '2026-12-02T17:00:00.000Z');
});

test('daily, monthly and quarterly bounds include start and exclude end', () => {
  const date = selectSalesPeriod({ period: 'day', date: '2026-12-02' });
  assert.equal(date.from.toISOString(), '2026-12-01T17:00:00.000Z');
  assert.equal(date.to.toISOString(), '2026-12-02T17:00:00.000Z');
  const feb = selectSalesPeriod({ period: 'month', month: '2026-02' });
  assert.equal(feb.from.toISOString(), '2026-01-31T17:00:00.000Z');
  assert.equal(feb.to.toISOString(), '2026-02-28T17:00:00.000Z');
  const q4 = selectSalesPeriod({ period: 'quarter', year: '2026', quarter: '4' });
  assert.equal(q4.from.toISOString(), '2026-09-30T17:00:00.000Z');
  assert.equal(q4.to.toISOString(), '2026-12-31T17:00:00.000Z');
});

test('invalid calendar dates and periods are rejected', () => {
  for (const entry of [
    { period: 'day', date: '2026-02-31' },
    { period: 'day', date: '2026-2-1' },
    { period: 'month', month: '2026-13' },
    { period: 'quarter', quarter: '5' },
    { period: 'year' }
  ]) assert.throws(() => selectSalesPeriod(entry));
});

test('export CSV escapes quotations and formula injection', () => {
  assert.equal(csvCell('=SUM(A1:A2)'), '"\'=SUM(A1:A2)"');
  assert.equal(csvCell('foo"bar'), '"foo""bar"');
  assert.equal(csvRow(['Mã đơn', 250000]), '"Mã đơn","250000"\r\n');
});
