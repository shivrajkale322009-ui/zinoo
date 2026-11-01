import test from 'node:test';
import assert from 'node:assert/strict';
import { getDailyLeadCalls } from './leadCallAnalytics.js';

test('counts distinct leads per date across repeated and zero-padded note dates', () => {
  const days = getDailyLeadCalls([
    { id: 'a', notes: [{ text: '07-10 called; 7-10 follow up; 08-10 called', createdAt: '2026-10-08' }, { text: '7-10 again', createdAt: '2026-10-08' }] },
    { id: 'b', notes: [{ text: '07-10 spoke', createdAt: '2026-10-07' }] }
  ], '2026-10');
  assert.equal(days.length, 31);
  assert.equal(days[6].count, 2);
  assert.equal(days[7].count, 1);
  assert.equal(days[0].count, 0);
});
test('ignores invalid dates and other months or years, and respects explicit years', () => {
  const days = getDailyLeadCalls([{ id: 'a', notes: [{ text: '31-02 00-02 29-02 07-10 10-02-2024 12-02', createdAt: '2025-02-12' }] }], '2024-02');
  assert.equal(days.length, 29);
  assert.equal(days[9].count, 1);
  assert.equal(days.reduce((sum, day) => sum + day.count, 0), 1);
  assert.equal(getDailyLeadCalls([{ notes: null }], '2026-10').every((day) => day.count === 0), true);
});
