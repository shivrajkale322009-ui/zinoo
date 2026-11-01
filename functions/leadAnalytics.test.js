const test = require('node:test');
const assert = require('node:assert/strict');
const { getLeadAnalytics } = require('./leadAnalytics');

function createCollection(documents = [], { failOnPage = -1, error = Object.assign(new Error('offline'), { code: 'unavailable' }), countValues = [] } = {}) {
  let pageNumber = 0;
  let countCalls = 0;
  return {
    get countCalls() { return countCalls; },
    count() {
      return { get: async () => { const index = countCalls++; return { data: () => ({ count: countValues[index] ?? documents.length }) }; } };
    },
    select(...fields) {
      assert.ok(fields.includes('notes'));
      assert.ok(fields.includes('stage'));
      assert.ok(!fields.includes('phone'));
      return this;
    },
    orderBy(field) {
      assert.equal(field, '__name__');
      const query = {
        max: 0,
        after: -1,
        limit(size) { this.max = size; return this; },
        startAfter(document) { this.after = document.index; return this; },
        async get() {
          const currentPage = pageNumber++;
          if (currentPage === failOnPage) throw error;
          const selected = documents.slice(this.after + 1, this.after + 1 + this.max);
          const docs = selected.map((data, offset) => ({
            id: `lead-${this.after + 1 + offset}`,
            index: this.after + 1 + offset,
            data: () => data,
          }));
          return { docs, size: docs.length };
        },
      };
      return query;
    },
  };
}

test('one lead with one meaningful text note is counted', async () => {
  const result = await getLeadAnalytics({ collectionRef: createCollection([{ notes: [{ text: 'Called about a site visit' }] }]), metric: 'leads_with_notes' });
  assert.equal(result.complete, true);
  assert.equal(result.count, 1);
  assert.equal(result.totalLeads, 1);
  assert.equal(result.percentage, 100);
});

test('multiple notes on one lead still count as one lead', async () => {
  const result = await getLeadAnalytics({ collectionRef: createCollection([{ notes: [{ text: 'First note' }, { text: 'Second note' }] }]), metric: 'leads_with_notes' });
  assert.equal(result.count, 1);
});

test('missing notes field counts as no notes', async () => {
  const result = await getLeadAnalytics({ collectionRef: createCollection([{}]), metric: 'leads_without_notes' });
  assert.equal(result.count, 1);
});

test('null notes count as no notes', async () => {
  const result = await getLeadAnalytics({ collectionRef: createCollection([{ notes: null }]), metric: 'leads_without_notes' });
  assert.equal(result.count, 1);
});

test('a legacy empty-string notes field is not a note', async () => {
  const result = await getLeadAnalytics({ collectionRef: createCollection([{ notes: '' }]), metric: 'leads_without_notes' });
  assert.equal(result.count, 1);
});

test('empty and whitespace-only note text are not counted', async () => {
  const result = await getLeadAnalytics({
    collectionRef: createCollection([{ notes: [{ text: '' }, { text: '   \n  ' }] }]),
    metric: 'leads_without_notes',
  });
  assert.equal(result.count, 1);
});

test('an empty notes array counts as no notes', async () => {
  const result = await getLeadAnalytics({ collectionRef: createCollection([{ notes: [] }]), metric: 'leads_without_notes' });
  assert.equal(result.count, 1);
});

test('embedded CRM notes are counted from lead documents and not multiplied by note entries', async () => {
  const result = await getLeadAnalytics({
    collectionRef: createCollection([
      { notes: [{ id: 'one', text: 'Internal call note' }, { id: 'two', text: 'Visit note' }] },
      { notes: [] },
    ]),
    metric: 'leads_with_notes',
  });
  assert.equal(result.count, 1);
  assert.equal(result.totalLeads, 2);
});

test('pagination scans every page before returning a count', async () => {
  const collectionRef = createCollection([
    { notes: [{ text: 'one' }] },
    { notes: [] },
    { notes: [{ text: 'three' }] },
    { notes: [{ text: 'four' }] },
    { notes: [] },
  ]);
  const result = await getLeadAnalytics({ collectionRef, metric: 'leads_with_notes', pageSize: 2 });
  assert.equal(result.complete, true);
  assert.equal(result.scanned, 5);
  assert.equal(result.totalLeads, 5);
  assert.equal(result.count, 3);
});

test('a collection that changes during a scan is reported as incomplete', async () => {
  const result = await getLeadAnalytics({
    collectionRef: createCollection([{ notes: [{ text: 'one' }] }], { countValues: [1, 2] }),
    metric: 'leads_with_notes',
  });
  assert.equal(result.complete, false);
  assert.equal(result.count, null);
  assert.match(result.message, /changed during the scan/i);
});

test('empty CRM returns a complete zero count and zero percent', async () => {
  const result = await getLeadAnalytics({ collectionRef: createCollection([]), metric: 'leads_with_notes' });
  assert.equal(result.complete, true);
  assert.equal(result.count, 0);
  assert.equal(result.totalLeads, 0);
  assert.equal(result.percentage, 0);
});

test('an incomplete Firestore scan exposes no partial count', async () => {
  const result = await getLeadAnalytics({
    collectionRef: createCollection([
      { notes: [{ text: 'counted before failure' }] },
      { notes: [{ text: 'also in first page' }] },
      { notes: [] },
    ], { failOnPage: 1 }),
    metric: 'leads_with_notes',
    pageSize: 2,
  });
  assert.equal(result.complete, false);
  assert.equal(result.scanned, 2);
  assert.equal(result.count, null);
  assert.equal(result.totalLeads, null);
  assert.match(result.message, /no partial count/i);
});

test('note keyword matching is case-insensitive and scans note text only', async () => {
  const result = await getLeadAnalytics({
    collectionRef: createCollection([
      { name: 'NR', notes: [{ text: 'Asked about NR pricing' }] },
      { name: 'NR', notes: [{ text: 'Asked about visit timing' }] },
      { name: 'Another lead', notes: [{ text: 'nr follow-up' }] },
    ]),
    metric: 'leads_with_keyword_in_notes',
    filters: { noteKeyword: 'nr' },
  });
  assert.equal(result.count, 2);
  assert.equal(result.totalLeads, 3);
  assert.equal(result.percentage, 66.7);
});

test('lead creation periods include the full requested date in India time', async () => {
  const result = await getLeadAnalytics({
    collectionRef: createCollection([
      { createdAt: '2026-10-20T00:00:00.000Z' },
      { createdAt: '2026-10-19T17:30:00.000Z' },
      { date: '2026-10-20' },
    ]),
    metric: 'leads_created_in_period',
    filters: { startDate: '2026-10-20', endDate: '2026-10-20' },
  });
  assert.equal(result.complete, true);
  assert.equal(result.count, 2);
});

test('stage breakdowns aggregate records and apply allowlisted filters', async () => {
  const result = await getLeadAnalytics({
    collectionRef: createCollection([
      { stage: 'New', source: 'Website' },
      { stage: 'New', source: 'Website' },
      { stage: 'Purchased', source: 'Referral' },
    ]),
    metric: 'leads_by_stage',
    filters: { source: 'Website' },
  });
  assert.equal(result.complete, true);
  assert.equal(result.totalLeads, 2);
  assert.deepEqual(result.breakdown, [{ label: 'New', count: 2 }]);
  assert.deepEqual(result.appliedFilters, ['source=Website']);
});

test('conversion summary follows CRM stage and site-visit rules', async () => {
  const result = await getLeadAnalytics({
    collectionRef: createCollection([
      { stage: 'New', siteVisits: [] },
      { stage: 'Visit Scheduled', siteVisits: [] },
      { stage: 'Closed Won', siteVisits: [] },
      { stage: 'Closed Lost', siteVisits: [{ id: 'visit-1' }] },
    ]),
    metric: 'leads_conversion_summary',
  });
  assert.equal(result.count, null);
  assert.deepEqual(result.conversionRates, { leadToVisitPercent: 75, visitToDealPercent: 33, leadToDealPercent: 25 });
  assert.deepEqual(result.breakdown, [
    { label: 'Contacted leads', count: 3 },
    { label: 'Leads with a site visit or visit stage', count: 3 },
    { label: 'Closed lost', count: 1 },
    { label: 'Closed won', count: 1 },
  ]);
});

test('follow-up summary counts due, overdue, and upcoming dates using India time', async () => {
  const result = await getLeadAnalytics({
    collectionRef: createCollection([
      { stage: 'New', nextFollowUpAt: '2026-10-20T14:00:00' },
      { stage: 'Visit Scheduled', nextFollowUpAt: '2026-10-19T10:00:00' },
      { stage: 'New', nextFollowUpAt: '2026-10-21T10:00:00' },
      { stage: 'Closed Lost', nextFollowUpAt: '2026-10-19T10:00:00' },
    ]),
    metric: 'leads_follow_up_summary',
    now: new Date('2026-10-20T12:00:00.000Z'),
  });
  assert.deepEqual(result.breakdown, [
    { label: 'Leads with a scheduled follow-up', count: 4 },
    { label: 'Follow-ups due today', count: 1 },
    { label: 'Overdue follow-ups', count: 1 },
    { label: 'Upcoming follow-ups', count: 1 },
  ]);
});

test('total lead count uses Firestore aggregation without scanning records', async () => {
  const collectionRef = createCollection([{}]);
  const result = await getLeadAnalytics({ collectionRef, metric: 'total_leads' });
  assert.equal(result.count, 1);
  assert.equal(result.complete, true);
  assert.equal(result.scanned, 0);
  assert.equal(collectionRef.countCalls, 1);
});
