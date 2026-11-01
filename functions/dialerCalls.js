const { createHash } = require('node:crypto');

const OUTCOMES = new Set([
  '', 'Connected and discussed', 'No answer', 'Busy', 'Call rejected', 'Wrong number',
  'Interested', 'Not interested', 'Callback requested', 'Meeting scheduled',
  'Loan assistance required', 'Other'
]);
const STATUSES = new Set(['connected', 'missed', 'rejected', 'busy', 'failed', 'ended', 'unknown']);
const DIRECTIONS = new Set(['incoming', 'outgoing']);
const COLLECTIONS = new Set(['', 'leads', 'financeLeads']);

function normalizePhone(value) {
  const input = String(value || '').trim();
  if (!input) return '';
  const hasPlus = input.startsWith('+');
  const digits = input.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (hasPlus && digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return '';
}

function phoneVariants(normalized) {
  const digits = normalized.replace(/\D/g, '');
  const values = [normalized, digits];
  if (digits.startsWith('91') && digits.length === 12) {
    const national = digits.slice(2);
    const first = national.slice(0, 5);
    const last = national.slice(5);
    values.push(
      national, `0${national}`, `+91 ${first} ${last}`, `+91-${first}-${last}`,
      `+91 (${first}) ${last}`, `91 ${first} ${last}`, `${first} ${last}`,
      `${first}-${last}`, `0${first} ${last}`
    );
  }
  return [...new Set(values)];
}

function isAdminProfile(profile = {}) {
  return profile?.role === 'admin' || profile?.permissions?.admin === true;
}

function canReadLead(collectionName, data, uid, isAdmin) {
  if (collectionName === 'financeLeads') return data.ownerId === uid;
  return isAdmin || data.createdBy === uid || data.projectOwnerId === uid;
}

function safeLead(collectionName, id, data) {
  const phone = [data.phone, data.mobile, data.phoneNumber, data.mobileNormalized, data.phoneNormalized]
    .find((value) => String(value || '').trim()) || '';
  const toMillis = (value) => {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (value instanceof Date) return value.getTime();
    if (typeof value?.toMillis === 'function') return value.toMillis();
    const parsed = Date.parse(String(value || ''));
    return Number.isFinite(parsed) ? parsed : null;
  };
  const lastActivityMillis = Array.isArray(data.activities)
    ? data.activities.map((activity) => toMillis(activity?.createdAt)).filter(Number.isFinite).sort((left, right) => right - left)[0]
    : null;
  const lastInteractionAtMillis = [toMillis(data.lastInteractionAt), toMillis(data.lastContactAt), lastActivityMillis]
    .filter(Number.isFinite).sort((left, right) => right - left)[0] ?? null;
  return {
    id,
    collectionName,
    name: String(data.name || data.fullName || data.contactName || 'Unnamed contact').slice(0, 120),
    phone: String(phone).slice(0, 30),
    leadType: collectionName === 'financeLeads' ? 'loan' : String(data.leadType || data.propertyType || 'property').slice(0, 50),
    project: String(data.project || data.projectName || data.propertyLocality || '').slice(0, 120),
    stage: String(data.stage || data.status || '').slice(0, 60),
    assignedAgent: String(data.assignedAgentName || data.assignedAgent || '').slice(0, 120),
    nextFollowUpAtMillis: toMillis(data.nextFollowUpAt),
    lastInteractionAtMillis,
    notes: Array.isArray(data.notes) ? data.notes.map((n) => ({
      id: String(n.id || ''),
      text: String(n.text || '').slice(0, 300),
      createdAt: String(n.createdAt || ''),
      createdByName: String(n.createdByName || ''),
      callOutcome: String(n.callOutcome || ''),
      source: String(n.source || '')
    })).slice(0, 10) : []
  };
}

function createDialerCallHandlers({ db, onCall, HttpsError, FieldValue, Timestamp, callableOptions = {} }) {
  const authRequired = (request) => {
    if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Sign in to use Zinoo Dialer.');
    return request.auth.uid;
  };

  async function getProfile(uid) {
    const snapshot = await db.collection('users').doc(uid).get();
    if (!snapshot.exists || snapshot.data()?.deleted || snapshot.data()?.disabled) {
      throw new HttpsError('permission-denied', 'Your Zinoo account is not available.');
    }
    return snapshot.data();
  }

  const findDialerMatches = onCall(callableOptions, async (request) => {
    const uid = authRequired(request);
    const searchText = String(request.data?.searchText || request.data?.phoneNumber || '').trim().slice(0, 120);
    const phoneNumberNormalized = normalizePhone(searchText);
    if (!searchText) throw new HttpsError('invalid-argument', 'Enter a name, phone number, or lead identifier.');
    const profile = await getProfile(uid);
    const admin = isAdminProfile(profile);
    if (!phoneNumberNormalized) {
      const matches = new Map();
      const exact = await Promise.all(['leads', 'financeLeads'].map(async (collectionName) => {
        const item = await db.collection(collectionName).doc(searchText).get();
        return item.exists ? [{ collectionName, item }] : [];
      }));
      for (const group of exact) for (const record of group) {
        const data = record.item.data();
        if (canReadLead(record.collectionName, data, uid, admin)) matches.set(`${record.collectionName}:${record.item.id}`, safeLead(record.collectionName, record.item.id, data));
      }
      const load = async (ref, collectionName) => {
        const snapshot = await ref.limit(500).get();
        for (const item of snapshot.docs) {
          const data = item.data();
          if (!canReadLead(collectionName, data, uid, admin)) continue;
          const fields = [data.name, data.fullName, data.contactName, data.phone, data.mobile, item.id];
          if (fields.some((value) => String(value || '').toLowerCase().includes(searchText.toLowerCase()))) {
            matches.set(`${collectionName}:${item.id}`, safeLead(collectionName, item.id, data));
          }
        }
      };
      const searches = admin
        ? [load(db.collection('leads'), 'leads')]
        : [
          load(db.collection('leads').where('createdBy', '==', uid), 'leads'),
          load(db.collection('leads').where('projectOwnerId', '==', uid), 'leads')
        ];
      searches.push(load(db.collection('financeLeads').where('ownerId', '==', uid), 'financeLeads'));
      await Promise.all(searches);
      return { matches: [...matches.values()].slice(0, 40) };
    }
    const variants = phoneVariants(phoneNumberNormalized);
    const searches = [];
    const fields = [
      ['leads', ['phone', 'phoneNormalized', 'mobile', 'mobileNormalized', 'phoneNumber']],
      ['financeLeads', ['mobileNormalized', 'mobile', 'phone', 'phoneNormalized']]
    ];
    for (const [collectionName, searchFields] of fields) {
      for (const field of searchFields) {
        searches.push(db.collection(collectionName).where(field, 'in', variants).limit(100).get()
          .then((snapshot) => snapshot.docs.map((item) => ({ collectionName, item }))));
      }
    }
    const snapshots = await Promise.all(searches);
    const matches = new Map();
    for (const group of snapshots) for (const { collectionName, item } of group) {
      const data = item.data();
      if (!canReadLead(collectionName, data, uid, admin)) continue;
      const recordPhones = [data.phone, data.mobile, data.phoneNumber, data.mobileNormalized, data.phoneNormalized]
        .map(normalizePhone).filter(Boolean);
      if (!recordPhones.includes(phoneNumberNormalized)) continue;
      matches.set(`${collectionName}:${item.id}`, safeLead(collectionName, item.id, data));
    }
    return { matches: [...matches.values()].slice(0, 40) };
  });

  const createDialerLead = onCall(callableOptions, async (request) => {
    const uid = authRequired(request);
    const name = String(request.data?.name || '').trim();
    const phoneNumberNormalized = normalizePhone(request.data?.phoneNumber);
    const createRequestId = String(request.data?.idempotencyKey || '').trim();
    if (name.length < 2 || name.length > 120) throw new HttpsError('invalid-argument', 'Enter a name between 2 and 120 characters.');
    if (!phoneNumberNormalized) throw new HttpsError('invalid-argument', 'Enter a valid phone number.');
    if (createRequestId.length < 8 || createRequestId.length > 128) throw new HttpsError('invalid-argument', 'Lead request identifier is invalid.');
    const profile = await getProfile(uid);
    const ref = db.collection('leads').doc(createHash('sha256').update(`${uid}:dialer-lead:${createRequestId}`).digest('hex'));
    const alreadyCreated = await ref.get();
    if (alreadyCreated.exists) return { id: ref.id, name: alreadyCreated.data().name, phoneNumberNormalized };
    const variants = phoneVariants(phoneNumberNormalized);
    const [normalized, plain, finance] = await Promise.all([
      db.collection('leads').where('phoneNormalized', 'in', variants).limit(20).get(),
      db.collection('leads').where('phone', 'in', variants).limit(20).get(),
      db.collection('financeLeads').where('ownerId', '==', uid).where('mobileNormalized', 'in', variants).limit(20).get()
    ]);
    const matches = new Map([...normalized.docs, ...plain.docs].map((item) => [item.id, item]));
    const duplicateDocs = [...matches.values(), ...finance.docs];
    for (const item of duplicateDocs) {
      const lead = item.data();
      if (lead.ownerId === uid || lead.createdBy === uid || lead.projectOwnerId === uid) {
        throw new HttpsError('already-exists', 'A lead with this number already exists. Choose that lead instead.');
      }
    }
    await ref.set({
      name,
      phone: phoneNumberNormalized,
      phoneNormalized: phoneNumberNormalized,
      stage: 'New',
      source: 'Phone Call',
      createdBy: uid,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      assignedAgentId: uid,
      assignedAgentName: String(profile.displayName || profile.name || '').slice(0, 120)
    });
    return { id: ref.id, name, phoneNumberNormalized };
  });

  const recordDialerCall = onCall({ ...callableOptions, timeoutSeconds: 30 }, async (request) => {
    const uid = authRequired(request);
    const data = request.data || {};
    const normalized = normalizePhone(data.phoneNumberNormalized || data.phoneNumber);
    if (!normalized) throw new HttpsError('invalid-argument', 'A valid normalized phone number is required.');
    if (!DIRECTIONS.has(data.direction)) throw new HttpsError('invalid-argument', 'Call direction is invalid.');
    if (!STATUSES.has(data.callStatus)) throw new HttpsError('invalid-argument', 'Call status is invalid.');
    if (!OUTCOMES.has(data.outcome || '')) throw new HttpsError('invalid-argument', 'Call outcome is invalid.');
    const idempotencyKey = String(data.idempotencyKey || '').trim();
    if (idempotencyKey.length < 8 || idempotencyKey.length > 128) throw new HttpsError('invalid-argument', 'Call event identifier is invalid.');
    const startedAtMillis = Number(data.startedAtMillis);
    const now = Date.now();
    if (!Number.isFinite(startedAtMillis) || startedAtMillis < now - 1000 * 60 * 60 * 24 * 180 || startedAtMillis > now + 1000 * 60 * 10) {
      throw new HttpsError('invalid-argument', 'Call time is outside the supported range.');
    }
    const endedAtMillis = data.endedAtMillis == null ? null : Number(data.endedAtMillis);
    const durationSeconds = data.durationSeconds == null ? null : Number(data.durationSeconds);
    if ((endedAtMillis != null && (!Number.isFinite(endedAtMillis) || endedAtMillis < startedAtMillis || endedAtMillis > now + 1000 * 60 * 10))
      || (durationSeconds != null && (!Number.isInteger(durationSeconds) || durationSeconds < 0 || durationSeconds > 86400))) {
      throw new HttpsError('invalid-argument', 'Call timing details are invalid.');
    }
    const notes = String(data.notes || '').trim();
    if (notes.length > 2000) throw new HttpsError('invalid-argument', 'Notes must be 2,000 characters or fewer.');
    const leadCollection = String(data.leadCollection || '');
    const leadId = String(data.leadId || '');
    if (!COLLECTIONS.has(leadCollection) || Boolean(leadId) !== Boolean(leadCollection)) {
      throw new HttpsError('invalid-argument', 'The selected CRM record is invalid.');
    }
    const answeredAtMillis = data.answeredAtMillis == null ? null : Number(data.answeredAtMillis);
    if (answeredAtMillis != null && (!Number.isFinite(answeredAtMillis) || answeredAtMillis < startedAtMillis || answeredAtMillis > now + 1000 * 60 * 10)) {
      throw new HttpsError('invalid-argument', 'Answer time is invalid.');
    }
    const followUpMillis = data.followUpAtMillis == null ? null : Number(data.followUpAtMillis);
    if (followUpMillis != null && (!Number.isFinite(followUpMillis) || followUpMillis < now - 1000 * 60 * 60 || followUpMillis > now + 1000 * 60 * 60 * 24 * 730)) {
      throw new HttpsError('invalid-argument', 'Follow-up time is outside the supported range.');
    }
    const followUpDate = String(data.followUpDate || '').trim();
    const followUpTime = String(data.followUpTime || '').trim();
    const followUpReason = String(data.followUpReason || 'Callback requested from Zinoo Dialer').trim().slice(0, 120);
    if (followUpMillis != null && (!/^\d{4}-\d{2}-\d{2}$/.test(followUpDate) || !/^\d{2}:\d{2}$/.test(followUpTime))) {
      throw new HttpsError('invalid-argument', 'Provide the follow-up date and time.');
    }
    const profile = await getProfile(uid);
    const eventId = createHash('sha256').update(`${uid}:${idempotencyKey}`).digest('hex');
    const ref = db.collection('callActivities').doc(eventId);
    const leadRef = leadId ? db.collection(leadCollection).doc(leadId) : null;
    const followUpRef = leadCollection === 'financeLeads' && leadId && followUpMillis != null
      ? db.collection('financeFollowUps').doc(`${eventId}_followup`) : null;
    const auditRef = leadCollection === 'financeLeads' && followUpRef ? db.collection('financeAuditEvents').doc(`${eventId}_followup`) : null;
    await db.runTransaction(async (transaction) => {
      const reads = [transaction.get(ref)];
      if (leadRef) reads.push(transaction.get(leadRef));
      if (followUpRef) reads.push(transaction.get(followUpRef));
      const snapshots = await Promise.all(reads);
      const existing = snapshots[0];
      const leadSnapshot = leadRef ? snapshots[1] : null;
      const followUpSnapshot = followUpRef ? snapshots[2] : null;
      const existingCall = existing.exists ? existing.data() : {};
      const leadData = leadSnapshot?.exists ? leadSnapshot.data() : null;
      if (leadId && (!leadData || !canReadLead(leadCollection, leadData, uid, isAdminProfile(profile)))) {
        throw new HttpsError('permission-denied', 'You cannot add this call to the selected CRM record.');
      }
      const leadName = String(leadData?.name || leadData?.fullName || '').slice(0, 120);
      const effectiveFollowUpMillis = followUpMillis ?? existingCall.followUpAt?.toMillis?.() ?? null;
      const effectiveFollowUpDate = followUpDate || existingCall.followUpDate || '';
      const effectiveFollowUpTime = followUpTime || existingCall.followUpTime || '';
      const effectiveFollowUpReason = followUpDate ? followUpReason : (existingCall.followUpReason || followUpReason);
      const createdAt = existingCall.createdAt || FieldValue.serverTimestamp();
      transaction.set(ref, {
        agentId: uid,
        agentName: String(profile.displayName || profile.name || '').slice(0, 120),
        phoneNumberNormalized: normalized,
        direction: data.direction,
        startedAt: Timestamp.fromMillis(startedAtMillis),
        endedAt: endedAtMillis == null ? null : Timestamp.fromMillis(endedAtMillis),
        durationSeconds,
        answeredAt: answeredAtMillis == null ? null : Timestamp.fromMillis(answeredAtMillis),
        callStatus: data.callStatus,
        matchStatus: leadId ? 'matched' : 'unmatched',
        leadId: leadId || null,
        leadCollection: leadCollection || null,
        leadName: leadName || null,
        outcome: data.outcome || '',
        notes,
        followUpAt: effectiveFollowUpMillis == null ? null : Timestamp.fromMillis(effectiveFollowUpMillis),
        followUpDate: effectiveFollowUpDate,
        followUpTime: effectiveFollowUpTime,
        followUpReason: effectiveFollowUpReason,
        source: data.source === 'call_log' ? 'call_log' : 'telecom',
        idempotencyKey,
        createdAt,
        updatedAt: FieldValue.serverTimestamp()
      }, { merge: true });

      if (leadCollection === 'leads' && leadRef && leadData && (leadData.createdBy === uid || isAdminProfile(profile))) {
        const leadUpdates = {};
        const currentNotes = Array.isArray(leadData.notes) ? leadData.notes : [];
        const stableNoteId = `note_${eventId}`;
        const existingNoteIndex = currentNotes.findIndex((item) => item?.id === stableNoteId || item?.callActivityId === eventId);

        if (notes) {
          const agentName = String(profile.displayName || profile.name || 'Zinoo Dialer').slice(0, 120);
          const noteRecord = {
            id: stableNoteId,
            callActivityId: eventId,
            source: 'dialer',
            callOutcome: data.outcome || '',
            text: notes,
            createdAt: existingNoteIndex >= 0 && currentNotes[existingNoteIndex].createdAt ? currentNotes[existingNoteIndex].createdAt : new Date().toISOString(),
            createdByName: existingNoteIndex >= 0 && currentNotes[existingNoteIndex].createdByName ? currentNotes[existingNoteIndex].createdByName : agentName
          };
          if (existingNoteIndex >= 0) {
            leadUpdates.notes = currentNotes.map((item, index) => index === existingNoteIndex ? { ...item, ...noteRecord, updatedAt: new Date().toISOString(), updatedByName: agentName } : item);
          } else {
            leadUpdates.notes = [noteRecord, ...currentNotes];
          }
        }

        if (effectiveFollowUpMillis != null) {
          const current = Array.isArray(leadData.followUps) ? leadData.followUps : [];
          const record = {
            id: `${eventId}_followup`, date: effectiveFollowUpDate, time: effectiveFollowUpTime,
            reason: effectiveFollowUpReason, status: 'Pending', createdAt: new Date().toISOString()
          };
          const existingIndex = current.findIndex((item) => item?.id === record.id);
          leadUpdates.followUps = existingIndex < 0 ? [record, ...current] : current.map((item, index) => index === existingIndex ? { ...item, ...record } : item);
          leadUpdates.nextFollowUpAt = `${effectiveFollowUpDate}T${effectiveFollowUpTime}:00`;
          leadUpdates.nextFollowUpReason = effectiveFollowUpReason;
        }

        if (Object.keys(leadUpdates).length > 0) {
          leadUpdates.updatedAt = FieldValue.serverTimestamp();
          transaction.update(leadRef, leadUpdates);
        }
      } else if (effectiveFollowUpMillis != null && leadRef && leadData) {
        const followUpAt = Timestamp.fromMillis(effectiveFollowUpMillis);
        if (leadCollection === 'financeLeads' && leadData.ownerId === uid && followUpRef) {
          transaction.set(followUpRef, {
            ownerId: uid,
            leadId,
            assignedAgentId: uid,
            followUpAt,
            purpose: 'Other',
            notes: notes.slice(0, 500) || effectiveFollowUpReason,
            outcome: data.outcome || '',
            nextFollowUpAt: null,
            completed: false,
            completedAt: null,
            createdBy: uid,
            createdAt: followUpSnapshot?.exists ? followUpSnapshot.data().createdAt : createdAt,
            updatedAt: FieldValue.serverTimestamp()
          }, { merge: true });
          transaction.update(leadRef, { nextFollowUpAt: followUpAt, updatedAt: FieldValue.serverTimestamp() });
          if (auditRef) transaction.set(auditRef, {
            ownerId: uid, actorId: uid, leadId, action: 'follow_up_created',
            details: { source: 'dialer', callActivityId: eventId }, createdAt
          }, { merge: true });
        }
      }
    });
    return { id: eventId, status: 'saved' };
  });

  const deleteDialerCallHistory = onCall({ ...callableOptions, timeoutSeconds: 60 }, async (request) => {
    const uid = authRequired(request);
    let deleted = 0;
    while (true) {
      const page = await db.collection('callActivities').where('agentId', '==', uid).limit(400).get();
      if (page.empty) break;
      const batch = db.batch();
      page.docs.forEach((item) => batch.delete(item.ref));
      await batch.commit();
      deleted += page.size;
    }
    return { deleted };
  });

  return { findDialerMatches, createDialerLead, recordDialerCall, deleteDialerCallHistory };
}

module.exports = { createDialerCallHandlers, normalizePhone, phoneVariants, canReadLead };
