import {
  collection, doc, getDocs, limit, onSnapshot, orderBy, query,
  runTransaction, serverTimestamp, where
} from 'firebase/firestore';
import { db } from '../firebaseConfig';
import {
  canReferFinanceLead, canTransitionFinanceApplication, canTransitionFinanceLead,
  estimateCommission, getApplicableCommissionTerm,
  FINANCE_CONSENT_NOTICE_VERSION, FINANCE_CONSENT_PURPOSE, normalizeFinancePhone
} from '../utils/financeCrm';

const ownedQuery = (name, uid, sortField = 'createdAt', direction = 'desc', maxItems) => {
  const constraints = [where('ownerId', '==', uid), orderBy(sortField, direction)];
  if (maxItems) constraints.push(limit(maxItems));
  return query(collection(db, name), ...constraints);
};

const newOwnedId = (name) => doc(collection(db, name));

function auditRef() { return newOwnedId('financeAuditEvents'); }

export function subscribeFinanceWorkspace(uid, onChange, onError) {
  if (!uid) throw new Error('A signed-in user is required.');
  const initial = {
    leads: [], followUps: [], applications: [], partners: [], commissionTerms: [],
    commissionRecords: [], consentRecords: [], auditEvents: [], callActivities: []
  };
  const state = { ...initial };
  const unsubs = [];
  const subscriptions = [
    ['leads', 'financeLeads', 'createdAt', 'desc'],
    ['followUps', 'financeFollowUps', 'followUpAt', 'asc'],
    ['applications', 'financeApplications', 'updatedAt', 'desc'],
    ['partners', 'financePartners', 'name', 'asc'],
    ['commissionTerms', 'financeCommissionTerms', 'createdAt', 'desc'],
    ['commissionRecords', 'financeCommissionRecords', 'createdAt', 'desc'],
    ['consentRecords', 'financeConsentRecords', 'eventAt', 'desc', 300],
    ['auditEvents', 'financeAuditEvents', 'createdAt', 'desc', 300]
  ];
  subscriptions.forEach(([key, collectionName, sortField, direction, maxItems]) => {
    unsubs.push(onSnapshot(ownedQuery(collectionName, uid, sortField, direction, maxItems), (snapshot) => {
      state[key] = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      onChange({ ...state });
    }, () => onError('Finance workspace data could not be loaded. Check your connection and try again.')));
  });
  unsubs.push(onSnapshot(
    query(collection(db, 'callActivities'), where('agentId', '==', uid), orderBy('startedAt', 'desc'), limit(100)),
    (snapshot) => {
      state.callActivities = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      onChange({ ...state });
    },
    () => onError('Dialer activity could not be loaded. Check your connection and try again.')
  ));
  return () => unsubs.forEach((unsubscribe) => unsubscribe());
}

export async function findFinanceLeadDuplicates(uid, mobile) {
  const normalized = normalizeFinancePhone(mobile);
  if (!normalized) return [];
  const matches = await getDocs(query(collection(db, 'financeLeads'),
    where('ownerId', '==', uid), where('mobileNormalized', '==', normalized), limit(6)));
  return matches.docs.map((item) => ({ id: item.id, fullName: item.data().fullName, status: item.data().status }));
}

function makeAudit(uid, leadId, action, details = {}) {
  return {
    ownerId: uid, actorId: uid, leadId, action,
    details: Object.fromEntries(Object.entries(details).filter(([, value]) => value !== undefined && value !== null)),
    createdAt: serverTimestamp()
  };
}

export async function createFinanceLead(uid, form, profileName = '') {
  const ref = newOwnedId('financeLeads');
  const audit = auditRef();
  const granted = form.consentStatus === 'obtained';
  const consent = granted ? newOwnedId('financeConsentRecords') : null;
  const data = {
    ownerId: uid, createdBy: uid, assignedAgentId: uid,
    assignedAgentName: profileName || 'Me',
    fullName: String(form.fullName || '').trim(),
    mobile: String(form.mobile || '').trim(),
    mobileNormalized: normalizeFinancePhone(form.mobile),
    email: String(form.email || '').trim(),
    preferredContactMethod: form.preferredContactMethod,
    preferredContactTime: String(form.preferredContactTime || '').trim(),
    consentStatus: granted ? 'obtained' : 'not_obtained',
    consentObtainedAt: granted ? new Date(form.consentObtainedAt) : null,
    consentPurpose: granted ? FINANCE_CONSENT_PURPOSE : '',
    consentNoticeVersion: granted ? FINANCE_CONSENT_NOTICE_VERSION : '',
    latestConsentEventId: consent?.id || '',
    leadSource: form.leadSource,
    propertyCategory: form.propertyCategory,
    transactionType: form.transactionType,
    propertyCity: String(form.propertyCity || '').trim(),
    propertyLocality: String(form.propertyLocality || '').trim(),
    propertyValue: Number(form.propertyValue) || 0,
    propertyListingId: String(form.propertyListingId || '').trim(),
    propertyStatus: form.propertyStatus,
    loanCategory: form.loanCategory,
    desiredLoanAmount: Number(form.desiredLoanAmount),
    downPayment: Number(form.downPayment) || 0,
    employmentCategory: form.employmentCategory,
    incomeRange: String(form.incomeRange || '').trim(),
    preferredLender: String(form.preferredLender || '').trim(),
    additionalNotes: String(form.additionalNotes || '').trim(),
    status: 'New', statusSource: 'Internal', statusApplicationId: '',
    nextFollowUpAt: null,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp()
  };
  await runTransaction(db, async (transaction) => {
    transaction.set(ref, data);
    transaction.set(audit, makeAudit(uid, ref.id, 'lead_created', { status: 'New' }));
    if (granted) {
      transaction.set(consent, {
        ownerId: uid, actorId: uid, leadId: ref.id, action: 'granted',
        purpose: FINANCE_CONSENT_PURPOSE, noticeVersion: FINANCE_CONSENT_NOTICE_VERSION,
        eventAt: serverTimestamp()
      });
    }
  });
  return ref.id;
}

export async function updateFinanceLead(uid, leadId, updates) {
  const ref = doc(db, 'financeLeads', leadId);
  const audit = auditRef();
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists() || snapshot.data().ownerId !== uid) throw new Error('This lead is unavailable.');
    const current = { id: snapshot.id, ...snapshot.data() };
    const nextStatus = updates.status || current.status;
    const nextLead = { ...current, ...updates };
    if (['Referred to Partner', 'Application Submitted', 'Under Review', 'Approved', 'Disbursed', 'Rejected'].includes(nextStatus)
      && !updates.statusApplicationId && !current.statusApplicationId) {
      throw new Error('Application milestones must be recorded from a loan application.');
    }
    if (nextStatus === 'Disbursed' && updates.statusSource !== 'Partner confirmed' && current.statusSource !== 'Partner confirmed') {
      throw new Error('Only a partner-confirmed application can be recorded as disbursed.');
    }
    if (!canTransitionFinanceLead(current.status, nextStatus, nextLead)) {
      throw new Error('That status change is not available. Confirm customer consent before referring this lead.');
    }
    const safeUpdates = { ...updates, ...(updates.mobile ? { mobileNormalized: normalizeFinancePhone(updates.mobile) } : {}), updatedAt: serverTimestamp() };
    transaction.update(ref, safeUpdates);
    const auditAction = updates.status ? 'lead_status_changed' : 'lead_updated';
    transaction.set(audit, makeAudit(uid, leadId, auditAction, updates.status ? { from: current.status, to: updates.status, statusSource: updates.statusSource } : {}));
  });
}

export async function grantFinanceConsent(uid, leadId, consentDate) {
  const ref = doc(db, 'financeLeads', leadId);
  const consent = newOwnedId('financeConsentRecords');
  const audit = auditRef();
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists() || snapshot.data().ownerId !== uid) throw new Error('This lead is unavailable.');
    transaction.update(ref, {
      consentStatus: 'obtained', consentObtainedAt: new Date(consentDate),
      consentPurpose: FINANCE_CONSENT_PURPOSE,
      consentNoticeVersion: FINANCE_CONSENT_NOTICE_VERSION,
      latestConsentEventId: consent.id,
      updatedAt: serverTimestamp()
    });
    transaction.set(consent, {
      ownerId: uid, actorId: uid, leadId, action: 'granted',
      purpose: FINANCE_CONSENT_PURPOSE, noticeVersion: FINANCE_CONSENT_NOTICE_VERSION,
      eventAt: serverTimestamp()
    });
    transaction.set(audit, makeAudit(uid, leadId, 'consent_granted'));
  });
}

export async function revokeFinanceConsent(uid, leadId) {
  const ref = doc(db, 'financeLeads', leadId);
  const audit = auditRef();
  const consent = newOwnedId('financeConsentRecords');
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists() || snapshot.data().ownerId !== uid) throw new Error('This lead is unavailable.');
    if (snapshot.data().consentStatus !== 'obtained') return;
    transaction.update(ref, { consentStatus: 'revoked', latestConsentEventId: consent.id, updatedAt: serverTimestamp() });
    transaction.set(consent, { ownerId: uid, actorId: uid, leadId, action: 'revoked', purpose: FINANCE_CONSENT_PURPOSE, noticeVersion: FINANCE_CONSENT_NOTICE_VERSION, eventAt: serverTimestamp() });
    transaction.set(audit, makeAudit(uid, leadId, 'consent_revoked'));
  });
}

export async function createFinanceFollowUp(uid, form) {
  const ref = newOwnedId('financeFollowUps');
  const leadRef = doc(db, 'financeLeads', form.leadId);
  const batchAudit = auditRef();
  await runTransaction(db, async (transaction) => {
    const lead = await transaction.get(leadRef);
    if (!lead.exists() || lead.data().ownerId !== uid) throw new Error('This lead is unavailable.');
    const followUpAt = new Date(form.followUpAt);
    const nextFollowUpAt = form.nextFollowUpAt ? new Date(form.nextFollowUpAt) : null;
    transaction.set(ref, {
      ownerId: uid, leadId: form.leadId, assignedAgentId: uid,
      followUpAt, purpose: form.purpose, notes: String(form.notes || '').trim(),
      outcome: '', nextFollowUpAt, completed: false, completedAt: null,
      createdBy: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
    transaction.update(leadRef, { nextFollowUpAt: followUpAt, updatedAt: serverTimestamp() });
    transaction.set(batchAudit, makeAudit(uid, form.leadId, 'follow_up_created'));
  });
}

export async function completeFinanceFollowUp(uid, followUpId, outcome, nextFollowUpAt = '') {
  const ref = doc(db, 'financeFollowUps', followUpId);
  const audit = auditRef();
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists() || snapshot.data().ownerId !== uid) throw new Error('This follow-up is unavailable.');
    const followUp = snapshot.data();
    const leadRef = doc(db, 'financeLeads', followUp.leadId);
    const lead = await transaction.get(leadRef);
    transaction.update(ref, {
      completed: true, outcome: String(outcome || '').trim(),
      nextFollowUpAt: nextFollowUpAt ? new Date(nextFollowUpAt) : null,
      completedAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
    if (lead.exists() && lead.data().ownerId === uid && lead.data().nextFollowUpAt) {
      transaction.update(leadRef, { nextFollowUpAt: nextFollowUpAt ? new Date(nextFollowUpAt) : null, updatedAt: serverTimestamp() });
    }
    transaction.set(audit, makeAudit(uid, followUp.leadId, 'follow_up_completed'));
  });
}

export async function createFinanceApplication(uid, form) {
  const ref = newOwnedId('financeApplications');
  const leadRef = doc(db, 'financeLeads', form.leadId);
  const audit = auditRef();
  await runTransaction(db, async (transaction) => {
    const leadSnapshot = await transaction.get(leadRef);
    if (!leadSnapshot.exists() || leadSnapshot.data().ownerId !== uid) throw new Error('This lead is unavailable.');
    if (!canReferFinanceLead(leadSnapshot.data())) throw new Error('Record the customer’s consent for partner referral before adding an application.');
    const lead = leadSnapshot.data();
    const canStartReferral = ['Qualified', 'Documents Pending'].includes(lead.status);
    const alreadyInApplicationPipeline = ['Referred to Partner', 'Application Submitted', 'Under Review', 'Approved', 'Disbursed'].includes(lead.status);
    if (!canStartReferral && !alreadyInApplicationPipeline) throw new Error('Qualify the lead before recording a partner referral.');
    transaction.set(ref, {
      ownerId: uid, leadId: form.leadId, partnerId: form.partnerId,
      partnerName: String(form.partnerName || '').trim(),
      lenderName: String(form.lenderName || '').trim(), loanCategory: form.loanCategory,
      requestedAmount: Number(form.requestedAmount), referralDate: new Date(form.referralDate),
      partnerReference: String(form.partnerReference || '').trim(),
      status: 'Referred', statusSource: 'Internal', statusReportedAt: null,
      disbursalAmount: 0, disbursalConfirmed: false, disbursalConfirmedAt: null,
      commissionTermsReference: String(form.commissionTermsReference || '').trim(),
      notes: String(form.notes || '').trim(), createdBy: uid,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
    if (canStartReferral) transaction.update(leadRef, { status: 'Referred to Partner', statusSource: 'Internal', statusApplicationId: ref.id, updatedAt: serverTimestamp() });
    transaction.set(audit, makeAudit(uid, form.leadId, 'application_created', { applicationId: ref.id }));
  });
  return ref.id;
}

export async function updateFinanceApplication(uid, applicationId, updates, leadId) {
  const ref = doc(db, 'financeApplications', applicationId);
  const audit = auditRef();
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists() || snapshot.data().ownerId !== uid) throw new Error('This application is unavailable.');
    const current = snapshot.data();
    if (updates.status && !canTransitionFinanceApplication(current.status, updates.status)) {
      throw new Error('That application status change is not available.');
    }
    if (updates.status === 'Disbursed' && (!updates.disbursalConfirmed || !(Number(updates.disbursalAmount) > 0))) {
      throw new Error('Record a partner-confirmed disbursal amount before marking this application disbursed.');
    }
    if (['Approved', 'Disbursed'].includes(updates.status) && !['Partner reported', 'Partner confirmed'].includes(updates.statusSource)) {
      throw new Error('Use a partner-reported or partner-confirmed status for approval and disbursal.');
    }
    const leadRef = doc(db, 'financeLeads', leadId || current.leadId);
    const leadSnapshot = await transaction.get(leadRef);
    transaction.update(ref, { ...updates, updatedAt: serverTimestamp() });
    transaction.set(audit, makeAudit(uid, leadId || current.leadId, 'application_status_changed', { applicationId, status: updates.status, statusSource: updates.statusSource }));
    if (leadSnapshot.exists() && leadSnapshot.data().ownerId === uid && updates.status) {
      const leadStatus = updates.status === 'Application Submitted' ? 'Application Submitted'
        : updates.status === 'Under Review' ? 'Under Review'
          : updates.status === 'Approved' ? 'Approved'
            : updates.status === 'Disbursed' ? 'Disbursed'
              : updates.status === 'Rejected' ? 'Rejected'
                : updates.status === 'On Hold' ? 'On Hold' : null;
      if (leadStatus && canTransitionFinanceLead(leadSnapshot.data().status, leadStatus, leadSnapshot.data())) {
        transaction.update(leadRef, { status: leadStatus, statusSource: updates.statusSource || 'Internal', statusApplicationId: applicationId, updatedAt: serverTimestamp() });
      }
    }
  });
}

export async function saveFinancePartner(uid, form, partnerId = '') {
  const ref = partnerId ? doc(db, 'financePartners', partnerId) : newOwnedId('financePartners');
  const audit = auditRef();
  const data = {
    ownerId: uid, name: String(form.name || '').trim(), partnerType: form.partnerType,
    loanCategories: Array.isArray(form.loanCategories) ? form.loanCategories : [],
    contactName: String(form.contactName || '').trim(), contactEmail: String(form.contactEmail || '').trim(),
    contactPhone: String(form.contactPhone || '').trim(), onboardingStatus: form.onboardingStatus,
    agreementReference: String(form.agreementReference || '').trim(),
    agreementValidTo: form.agreementValidTo ? new Date(form.agreementValidTo) : null,
    notes: String(form.notes || '').trim(), updatedAt: serverTimestamp()
  };
  if (partnerId) {
    await runTransaction(db, async (transaction) => {
      const existing = await transaction.get(ref);
      if (!existing.exists() || existing.data().ownerId !== uid) throw new Error('This partner record is unavailable.');
      transaction.update(ref, data);
      transaction.set(audit, makeAudit(uid, '', 'partner_updated'));
    });
  } else {
    data.createdBy = uid;
    data.createdAt = serverTimestamp();
    await runTransaction(db, async (transaction) => {
      transaction.set(ref, data);
      transaction.set(audit, makeAudit(uid, '', 'partner_created'));
    });
  }
  return ref.id;
}

export async function saveFinanceCommissionTerms(uid, form, termId = '') {
  const ref = termId ? doc(db, 'financeCommissionTerms', termId) : newOwnedId('financeCommissionTerms');
  const audit = auditRef();
  const data = {
    ownerId: uid, partnerId: form.partnerId, partnerName: form.partnerName,
    loanCategory: form.loanCategory, basis: form.basis,
    ratePercent: form.basis === 'percentage' ? Number(form.ratePercent) : 0,
    fixedPayout: form.basis === 'fixed' ? Number(form.fixedPayout) : 0,
    effectiveFrom: String(form.effectiveFrom), effectiveTo: String(form.effectiveTo || ''),
    agreementReference: String(form.agreementReference || '').trim(),
    createdBy: uid, updatedAt: serverTimestamp()
  };
  if (termId) {
    await runTransaction(db, async (transaction) => {
      const existing = await transaction.get(ref);
      if (!existing.exists() || existing.data().ownerId !== uid) throw new Error('This commission term is unavailable.');
      transaction.update(ref, data);
      transaction.set(audit, makeAudit(uid, '', 'commission_terms_updated'));
    });
  } else {
    data.createdAt = serverTimestamp();
    await runTransaction(db, async (transaction) => {
      transaction.set(ref, data);
      transaction.set(audit, makeAudit(uid, '', 'commission_terms_created'));
    });
  }
  return ref.id;
}

export async function createCommissionRecord(uid, application, terms) {
  if (!application || application.status !== 'Disbursed' || !application.disbursalConfirmed) {
    throw new Error('Commission can only be recorded after a partner-confirmed disbursal.');
  }
  const estimate = estimateCommission(application, terms);
  const applicableTerm = getApplicableCommissionTerm(application, terms);
  const ref = doc(db, 'financeCommissionRecords', application.id);
  const audit = auditRef();
  await runTransaction(db, async (transaction) => {
    const currentApplication = await transaction.get(doc(db, 'financeApplications', application.id));
    if (!currentApplication.exists() || currentApplication.data().ownerId !== uid
      || currentApplication.data().status !== 'Disbursed' || currentApplication.data().disbursalConfirmed !== true) {
      throw new Error('The confirmed disbursal record is unavailable.');
    }
    if ((await transaction.get(ref)).exists()) throw new Error('A commission record already exists for this application.');
    transaction.set(ref, {
      ownerId: uid, leadId: application.leadId, applicationId: application.id,
      partnerId: application.partnerId, partnerName: application.partnerName,
      loanCategory: application.loanCategory, basis: applicableTerm?.basis || '',
      eligibleDisbursedAmount: Number(application.disbursalAmount),
      estimatedCommission: estimate, confirmedCommission: 0, adjustment: 0,
      paymentStatus: estimate == null ? 'Estimated' : 'Pending',
      commissionTermsReference: applicableTerm?.agreementReference || application.commissionTermsReference || '',
      paymentReference: '', paymentDate: null,
      createdBy: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
    transaction.set(audit, makeAudit(uid, application.leadId, 'commission_record_created', { applicationId: application.id }));
  });
  return ref.id;
}

export async function updateCommissionRecord(uid, recordId, updates) {
  const ref = doc(db, 'financeCommissionRecords', recordId);
  const audit = auditRef();
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists() || snapshot.data().ownerId !== uid) throw new Error('This commission record is unavailable.');
    const current = snapshot.data();
    if (['Confirmed', 'Paid'].includes(updates.paymentStatus) && !(Number(updates.confirmedCommission) >= 0)) throw new Error('Enter the reconciled commission amount.');
    if (updates.paymentStatus === 'Paid' && (!updates.paymentReference || !updates.paymentDate)) throw new Error('Add a payment reference and date before marking commission paid.');
    transaction.update(ref, { ...updates, updatedAt: serverTimestamp() });
    transaction.set(audit, makeAudit(uid, current.leadId, 'commission_record_updated', { paymentStatus: updates.paymentStatus }));
  });
}
