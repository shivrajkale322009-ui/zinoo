const test = require('node:test');
const assert = require('node:assert/strict');
const { createDialerCallHandlers, normalizePhone, phoneVariants } = require('./dialerCalls');

class TestHttpsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const makeDb = ({ profile = { displayName: 'Agent' }, leads = [], financeLeads = [] } = {}) => {
  const records = new Map();
  const rows = { users: [{ id: 'agent-1', data: profile }], leads, financeLeads };
  const snapshotOf = (items) => ({ docs: items.map((row) => ({ id: row.id, data: () => row.data })) });
  const query = (name, selected = rows[name] || []) => ({
    limit: (count) => ({ get: async () => snapshotOf(selected.slice(0, count)) }),
    where: (field, operator, expected) => {
      const filtered = selected.filter((row) => operator === 'in'
        ? expected.includes(row.data[field])
        : row.data[field] === expected);
      return query(name, filtered);
    }
  });
  const collection = (name) => ({
    ...query(name),
    doc: (id) => ({
      id,
      get: async () => {
        const item = rows[name]?.find((row) => row.id === id);
        return item ? { exists: true, id, data: () => item.data } : { exists: false };
      },
      ref: { id }
    }),
    where: (field, operator, values) => query(name).where(field, operator, values)
  });
  return {
    collection,
    records,
    runTransaction: async (action) => action({
      get: async (ref) => {
        if (records.has(ref.id)) return { exists: true, id: ref.id, data: () => records.get(ref.id) };
        const found = [].concat(rows.users || [], rows.leads || [], rows.financeLeads || []).find((r) => r.id === ref.id);
        if (found) {
          records.set(ref.id, { ...found.data });
          return { exists: true, id: ref.id, data: () => records.get(ref.id) };
        }
        return { exists: false };
      },
      set: (ref, value, options) => records.set(ref.id, options?.merge ? { ...(records.get(ref.id) || {}), ...value } : value),
      update: (ref, value) => records.set(ref.id, { ...(records.get(ref.id) || {}), ...value })
    }),
    batch: () => ({ delete: () => {}, commit: async () => {} })
  };
};

const timestamp = { fromMillis: (millis) => ({ millis }) };
const fieldValue = { serverTimestamp: () => 'server-time' };
const handlers = (db) => createDialerCallHandlers({
  db,
  onCall: (_options, callback) => callback,
  HttpsError: TestHttpsError,
  FieldValue: fieldValue,
  Timestamp: timestamp
});

test('Indian phone numbers normalize consistently and preserve international E.164 numbers', () => {
  assert.equal(normalizePhone('098765 43210'), '+919876543210');
  assert.equal(normalizePhone('+91 98765 43210'), '+919876543210');
  assert.equal(normalizePhone('+1 (415) 555-0100'), '+14155550100');
  assert.equal(normalizePhone('123'), '');
  assert.deepEqual(phoneVariants('+919876543210').slice(0, 4), ['+919876543210', '919876543210', '9876543210', '09876543210']);
  assert.ok(phoneVariants('+919876543210').includes('+91 98765 43210'));
});

test('lead matching returns only records the authenticated agent can already read', async () => {
  const same = { phoneNormalized: '+919876543210', name: 'Asha' };
  const db = makeDb({
    leads: [
      { id: 'owned', data: { ...same, createdBy: 'agent-1' } },
      { id: 'shared', data: { ...same, projectOwnerId: 'agent-1' } },
      { id: 'private', data: { ...same, createdBy: 'another-agent' } }
    ],
    financeLeads: [
      { id: 'finance-owned', data: { mobileNormalized: '9876543210', ownerId: 'agent-1', fullName: 'Finance lead' } },
      { id: 'finance-private', data: { mobileNormalized: '9876543210', ownerId: 'another-agent', fullName: 'Private finance lead' } }
    ]
  });
  const result = await handlers(db).findDialerMatches({ auth: { uid: 'agent-1' }, data: { phoneNumber: '9876543210' } });
  assert.deepEqual(result.matches.map((item) => item.id).sort(), ['finance-owned', 'owned', 'shared']);
});

test('CRM search supports names and lead identifiers without returning inaccessible records', async () => {
  const db = makeDb({
    leads: [
      { id: 'lead-asha', data: { name: 'Asha Shah', phone: '+919876543210', createdBy: 'agent-1' } },
      { id: 'lead-private', data: { name: 'Asha Private', createdBy: 'another-agent' } }
    ],
    financeLeads: [{ id: 'loan-asha', data: { fullName: 'Asha Finance', ownerId: 'agent-1', mobile: '9876543210' } }]
  });
  const find = handlers(db).findDialerMatches;
  const byName = await find({ auth: { uid: 'agent-1' }, data: { searchText: 'Asha' } });
  assert.deepEqual(byName.matches.map((item) => item.id).sort(), ['lead-asha', 'loan-asha']);
  const byId = await find({ auth: { uid: 'agent-1' }, data: { searchText: 'lead-asha' } });
  assert.deepEqual(byId.matches.map((item) => item.id), ['lead-asha']);
  const inaccessible = await find({ auth: { uid: 'agent-1' }, data: { searchText: 'lead-private' } });
  assert.deepEqual(inaccessible.matches, []);
});

test('call ingestion stores an idempotent activity using server-owned agent attribution', async () => {
  const db = makeDb();
  const save = handlers(db).recordDialerCall;
  const payload = {
    idempotencyKey: 'event-key-0001', phoneNumberNormalized: '+919876543210', direction: 'outgoing',
    startedAtMillis: Date.now(), callStatus: 'connected', durationSeconds: 17, outcome: 'Interested',
    notes: 'Asked about a site visit.'
  };
  const request = { auth: { uid: 'agent-1' }, data: payload };
  const first = await save(request);
  const second = await save(request);
  assert.equal(first.id, second.id);
  assert.equal(db.records.size, 1);
  assert.equal([...db.records.values()][0].agentId, 'agent-1');
});

test('call ingestion rejects an inaccessible CRM link and invalid status', async () => {
  const db = makeDb({ leads: [{ id: 'private', data: { phone: '+919876543210', createdBy: 'other' } }] });
  const save = handlers(db).recordDialerCall;
  const base = {
    idempotencyKey: 'event-key-0002', phoneNumberNormalized: '+919876543210', direction: 'incoming',
    startedAtMillis: Date.now(), callStatus: 'connected', leadCollection: 'leads', leadId: 'private'
  };
  await assert.rejects(save({ auth: { uid: 'agent-1' }, data: base }), { code: 'permission-denied' });
  await assert.rejects(save({ auth: { uid: 'agent-1' }, data: { ...base, callStatus: 'ringing?' , leadId: '' , leadCollection: '' } }), { code: 'invalid-argument' });
});

test('saving call with notes creates callActivity and syncs note to CRM lead.notes without duplicating on retry', async () => {
  const existingNote = { id: 'note_prior', text: 'Existing buyer note', createdAt: '2026-10-28T10:00:00.000Z', createdByName: 'Prior Agent' };
  const leadDoc = {
    id: 'lead-1',
    data: {
      name: 'Rohan Sharma',
      phone: '+919876543210',
      phoneNormalized: '+919876543210',
      createdBy: 'agent-1',
      notes: [existingNote]
    }
  };
  const db = makeDb({
    profile: { displayName: 'Sales Agent Amit' },
    leads: [leadDoc]
  });
  const save = handlers(db).recordDialerCall;

  const payload = {
    idempotencyKey: 'event-wrapup-001',
    phoneNumberNormalized: '+919876543210',
    direction: 'outgoing',
    startedAtMillis: Date.now(),
    callStatus: 'connected',
    durationSeconds: 120,
    outcome: 'Interested',
    notes: 'Discussed 2 BHK availability in Chakan. Requested callback tomorrow.',
    leadCollection: 'leads',
    leadId: 'lead-1'
  };

  const res1 = await save({ auth: { uid: 'agent-1' }, data: payload });
  assert.equal(res1.status, 'saved');

  // Verify call activity was created
  const callActivity = db.records.get(res1.id);
  assert.ok(callActivity);
  assert.equal(callActivity.notes, 'Discussed 2 BHK availability in Chakan. Requested callback tomorrow.');
  assert.equal(callActivity.outcome, 'Interested');

  // Verify lead document notes array was updated
  const updatedLead = db.records.get('lead-1');
  assert.ok(updatedLead);
  assert.equal(updatedLead.notes.length, 2);
  const syncedNote = updatedLead.notes[0];
  assert.equal(syncedNote.id, `note_${res1.id}`);
  assert.equal(syncedNote.callActivityId, res1.id);
  assert.equal(syncedNote.source, 'dialer');
  assert.equal(syncedNote.callOutcome, 'Interested');
  assert.equal(syncedNote.text, 'Discussed 2 BHK availability in Chakan. Requested callback tomorrow.');
  assert.equal(syncedNote.createdByName, 'Sales Agent Amit');
  // Existing note is preserved
  assert.equal(updatedLead.notes[1].id, 'note_prior');

  // Resubmitting the same call (idempotent retry or updated wrap-up note) must not duplicate the note
  const res2 = await save({
    auth: { uid: 'agent-1' },
    data: { ...payload, notes: 'Updated note: Discussed 2 BHK and loan assistance.' }
  });
  assert.equal(res2.id, res1.id);
  const leadAfterRetry = db.records.get('lead-1');
  assert.equal(leadAfterRetry.notes.length, 2, 'Notes length must still be 2, no duplicates created');
  assert.equal(leadAfterRetry.notes[0].text, 'Updated note: Discussed 2 BHK and loan assistance.');
  assert.equal(leadAfterRetry.notes[0].id, `note_${res1.id}`);
});

test('saving call without notes does not create an empty CRM note', async () => {
  const leadDoc = {
    id: 'lead-2',
    data: {
      name: 'Pooja Patil',
      phone: '+919876543210',
      createdBy: 'agent-1',
      notes: []
    }
  };
  const db = makeDb({ leads: [leadDoc] });
  const save = handlers(db).recordDialerCall;

  const payload = {
    idempotencyKey: 'event-no-note-001',
    phoneNumberNormalized: '+919876543210',
    direction: 'outgoing',
    startedAtMillis: Date.now(),
    callStatus: 'missed',
    outcome: 'No answer',
    notes: '   ',
    leadCollection: 'leads',
    leadId: 'lead-2'
  };

  const res = await save({ auth: { uid: 'agent-1' }, data: payload });
  assert.equal(res.status, 'saved');
  const lead = db.records.get('lead-2');
  // If notes was whitespace or empty, lead.notes remains unchanged (length 0)
  assert.equal(lead ? lead.notes?.length || 0 : 0, 0);
});

test('saving call with follow-up updates follow-up and notes in a single transaction', async () => {
  const leadDoc = {
    id: 'lead-3',
    data: {
      name: 'Vikas Kumar',
      phone: '+919876543210',
      createdBy: 'agent-1',
      notes: [],
      followUps: []
    }
  };
  const db = makeDb({ leads: [leadDoc] });
  const save = handlers(db).recordDialerCall;

  const followUpAt = Date.now() + 86400000;
  const payload = {
    idempotencyKey: 'event-followup-001',
    phoneNumberNormalized: '+919876543210',
    direction: 'outgoing',
    startedAtMillis: Date.now(),
    callStatus: 'connected',
    outcome: 'Callback requested',
    notes: 'Call requested tomorrow 3pm to review brochure.',
    followUpAtMillis: followUpAt,
    followUpDate: '2026-10-30',
    followUpTime: '15:00',
    followUpReason: 'Review brochure',
    leadCollection: 'leads',
    leadId: 'lead-3'
  };

  const res = await save({ auth: { uid: 'agent-1' }, data: payload });
  assert.equal(res.status, 'saved');
  const lead = db.records.get('lead-3');
  assert.ok(lead);
  assert.equal(lead.notes.length, 1);
  assert.equal(lead.notes[0].text, 'Call requested tomorrow 3pm to review brochure.');
  assert.equal(lead.followUps.length, 1);
  assert.equal(lead.followUps[0].reason, 'Review brochure');
  assert.equal(lead.nextFollowUpAt, '2026-10-30T15:00:00');
  assert.equal(lead.nextFollowUpReason, 'Review brochure');
});
