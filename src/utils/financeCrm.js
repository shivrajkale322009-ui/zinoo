export const FINANCE_LEAD_STATUSES = Object.freeze([
  'New', 'Contact Pending', 'Contacted', 'Qualified', 'Documents Pending',
  'Referred to Partner', 'Application Submitted', 'Under Review', 'Approved',
  'Disbursed', 'Rejected', 'On Hold', 'Lost'
]);

export const FINANCE_LEAD_SOURCES = Object.freeze([
  'Zinoo Properties', 'Zinoo Flats', 'Zinoo Plots', 'Zinoo Offices',
  'Direct enquiry', 'Broker referral', 'Other'
]);

export const PROPERTY_CATEGORIES = Object.freeze(['Flat', 'House', 'Plot', 'Office', 'Other']);
export const TRANSACTION_TYPES = Object.freeze(['New purchase', 'Resale', 'Construction', 'Other']);
export const PROPERTY_STATUSES = Object.freeze(['Identified', 'Searching', 'Not Yet Selected']);
export const LOAN_CATEGORIES = Object.freeze([
  'Home Loan', 'Plot/Construction Loan', 'Loan Against Property', 'Personal Loan',
  'Business Loan', 'Balance Transfer', 'Top-up', 'Other'
]);
export const EMPLOYMENT_CATEGORIES = Object.freeze(['Salaried', 'Self-employed', 'Other']);
export const CONTACT_METHODS = Object.freeze(['Phone', 'WhatsApp', 'Email']);
export const PARTNER_TYPES = Object.freeze(['DSA network', 'Bank', 'NBFC', 'Authorised referral partner']);
export const PARTNER_STATUSES = Object.freeze(['Considering', 'Onboarding', 'Active', 'Inactive']);
export const FOLLOW_UP_PURPOSES = Object.freeze([
  'Initial contact', 'Understand requirements', 'Collect update', 'Document reminder',
  'Partner status check', 'Other'
]);
export const APPLICATION_STATUSES = Object.freeze([
  'Referred', 'Application Submitted', 'Under Review', 'Approved', 'Disbursed',
  'Rejected', 'On Hold'
]);
export const STATUS_SOURCES = Object.freeze(['Internal', 'Customer reported', 'Partner reported', 'Partner confirmed']);
export const COMMISSION_STATUSES = Object.freeze(['Estimated', 'Pending', 'Confirmed', 'Paid', 'Reversed']);
export const FINANCE_CONSENT_NOTICE_VERSION = 'finance-referral-v1';
export const FINANCE_CONSENT_PURPOSE = 'Share the customer’s finance enquiry with an authorised loan partner for referral follow-up.';

const TRANSITIONS = Object.freeze({
  New: ['Contact Pending', 'Contacted', 'On Hold', 'Lost'],
  'Contact Pending': ['Contacted', 'Qualified', 'On Hold', 'Lost'],
  Contacted: ['Qualified', 'Documents Pending', 'On Hold', 'Lost'],
  Qualified: ['Documents Pending', 'Referred to Partner', 'On Hold', 'Lost'],
  'Documents Pending': ['Qualified', 'Referred to Partner', 'On Hold', 'Lost'],
  'Referred to Partner': ['Application Submitted', 'Under Review', 'Rejected', 'On Hold', 'Lost'],
  'Application Submitted': ['Under Review', 'Approved', 'Rejected', 'On Hold', 'Lost'],
  'Under Review': ['Approved', 'Rejected', 'On Hold', 'Lost'],
  Approved: ['Disbursed', 'Rejected', 'On Hold'],
  Disbursed: [],
  Rejected: ['On Hold'],
  'On Hold': FINANCE_LEAD_STATUSES.filter((status) => !['Disbursed', 'On Hold'].includes(status)),
  Lost: ['New']
});

export function normalizeFinancePhone(value = '') {
  let digits = String(value).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits;
}

export function validateFinanceLead(values = {}) {
  const errors = {};
  if (!String(values.fullName || '').trim()) errors.fullName = 'Enter the customer’s full name.';
  const mobile = normalizeFinancePhone(values.mobile);
  if (!/^[6-9]\d{9}$/.test(mobile)) errors.mobile = 'Enter a valid 10-digit Indian mobile number.';
  const email = String(values.email || '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) errors.email = 'Enter a valid email address.';
  if (!CONTACT_METHODS.includes(values.preferredContactMethod)) errors.preferredContactMethod = 'Choose a contact method.';
  if (!FINANCE_LEAD_SOURCES.includes(values.leadSource)) errors.leadSource = 'Choose a lead source.';
  if (!PROPERTY_CATEGORIES.includes(values.propertyCategory)) errors.propertyCategory = 'Choose a property category.';
  if (!TRANSACTION_TYPES.includes(values.transactionType)) errors.transactionType = 'Choose a transaction type.';
  if (!String(values.propertyCity || '').trim()) errors.propertyCity = 'Enter the property city.';
  if (!PROPERTY_STATUSES.includes(values.propertyStatus)) errors.propertyStatus = 'Choose a property status.';
  if (!LOAN_CATEGORIES.includes(values.loanCategory)) errors.loanCategory = 'Choose a loan category.';
  if (!(Number(values.desiredLoanAmount) > 0)) errors.desiredLoanAmount = 'Enter a requested amount above zero.';
  if (!EMPLOYMENT_CATEGORIES.includes(values.employmentCategory)) errors.employmentCategory = 'Choose an employment category.';
  if (values.propertyValue !== '' && values.propertyValue != null && !(Number(values.propertyValue) > 0)) errors.propertyValue = 'Enter a valid property value.';
  if (values.downPayment !== '' && values.downPayment != null && !(Number(values.downPayment) >= 0)) errors.downPayment = 'Enter a valid down payment.';
  if (values.consentStatus === 'obtained' && (!values.consentObtainedAt || !values.consentConfirmed)) {
    errors.consentStatus = 'Confirm when and how the customer agreed to the partner referral notice.';
  }
  return errors;
}

export function canReferFinanceLead(lead) {
  return Boolean(lead && lead.consentStatus === 'obtained' && lead.consentObtainedAt && lead.consentPurpose && lead.consentNoticeVersion);
}

export function canTransitionFinanceLead(fromStatus, toStatus, lead) {
  if (fromStatus === toStatus) return true;
  if (!(TRANSITIONS[fromStatus] || []).includes(toStatus)) return false;
  if (['Referred to Partner', 'Application Submitted', 'Under Review', 'Approved', 'Disbursed'].includes(toStatus)) {
    return canReferFinanceLead(lead);
  }
  return true;
}

const APPLICATION_TRANSITIONS = Object.freeze({
  Referred: ['Application Submitted', 'Under Review', 'Rejected', 'On Hold'],
  'Application Submitted': ['Under Review', 'Approved', 'Rejected', 'On Hold'],
  'Under Review': ['Approved', 'Rejected', 'On Hold'],
  Approved: ['Disbursed', 'Rejected', 'On Hold'],
  Disbursed: [],
  Rejected: ['On Hold'],
  'On Hold': ['Application Submitted', 'Under Review', 'Approved', 'Rejected']
});

export function canTransitionFinanceApplication(fromStatus, toStatus) {
  return fromStatus === toStatus || (APPLICATION_TRANSITIONS[fromStatus] || []).includes(toStatus);
}

export function getFollowUpBucket(followUp, now = new Date()) {
  if (followUp.completed) return 'Completed';
  const date = followUp.followUpAt?.toDate ? followUp.followUpAt.toDate() : new Date(followUp.followUpAt);
  if (!Number.isFinite(date.getTime())) return 'Upcoming';
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (date < startOfToday) return 'Overdue';
  if (date >= startOfToday && date < endOfToday) return 'Today';
  return 'Upcoming';
}

export function getApplicableCommissionTerm(application, terms = []) {
  const disbursed = Number(application?.disbursalAmount);
  if (application?.status !== 'Disbursed' || !application?.disbursalConfirmed || !(disbursed > 0)) return null;
  const date = application?.disbursalConfirmedAt?.toDate
    ? application.disbursalConfirmedAt.toDate()
    : new Date(application?.disbursalConfirmedAt || application?.updatedAt?.toDate?.() || application?.updatedAt || Date.now());
  return terms.find((item) => item.partnerId === application.partnerId
    && (item.loanCategory === 'Any' || item.loanCategory === application.loanCategory)
    && new Date(item.effectiveFrom) <= date
    && (!item.effectiveTo || new Date(item.effectiveTo) >= date));
}

export function estimateCommission(application, terms = []) {
  const disbursed = Number(application?.disbursalAmount);
  if (application?.status !== 'Disbursed' || !application?.disbursalConfirmed || !(disbursed > 0)) return null;
  const term = getApplicableCommissionTerm(application, terms);
  if (!term) return null;
  if (term.basis === 'percentage' && Number.isFinite(Number(term.ratePercent))) {
    return Math.round((disbursed * Number(term.ratePercent)) / 100);
  }
  if (term.basis === 'fixed' && Number.isFinite(Number(term.fixedPayout))) return Math.round(Number(term.fixedPayout));
  return null;
}

export function deriveFinanceMetrics({ leads = [], followUps = [], applications = [], commissionRecords = [], commissionTerms = [], now = new Date() }) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const reconciledApps = new Set(commissionRecords.filter((record) => ['Confirmed', 'Paid', 'Reversed'].includes(record.paymentStatus)).map((record) => record.applicationId));
  const expectedCommission = applications.reduce((sum, application) => {
    if (reconciledApps.has(application.id)) return sum;
    const estimated = estimateCommission(application, commissionTerms) || 0;
    return sum + estimated;
  }, 0);
  const earnedCommission = commissionRecords.reduce((sum, record) => (
    ['Confirmed', 'Paid'].includes(record.paymentStatus) ? sum + Number(record.confirmedCommission || 0) : sum
  ), 0);
  return {
    totalLeads: leads.length,
    newLeads: leads.filter((lead) => lead.status === 'New').length,
    contacted: leads.filter((lead) => lead.status === 'Contacted').length,
    qualified: leads.filter((lead) => lead.status === 'Qualified').length,
    applicationsSubmitted: applications.filter((application) => application.status === 'Application Submitted').length,
    loansDisbursed: applications.filter((application) => application.status === 'Disbursed' && application.disbursalConfirmed).length,
    followUpsDueToday: followUps.filter((followUp) => {
      const date = followUp.followUpAt?.toDate ? followUp.followUpAt.toDate() : new Date(followUp.followUpAt);
      return !followUp.completed && date >= today && date < tomorrow;
    }).length,
    expectedCommission,
    earnedCommission
  };
}
