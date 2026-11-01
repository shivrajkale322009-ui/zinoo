import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canReferFinanceLead, canTransitionFinanceApplication, canTransitionFinanceLead,
  deriveFinanceMetrics, estimateCommission, getFollowUpBucket,
  normalizeFinancePhone, validateFinanceLead
} from './financeCrm.js';

const consentedLead = {
  consentStatus: 'obtained', consentObtainedAt: new Date('2026-10-20T09:00:00'),
  consentPurpose: 'Share finance enquiry with an authorised partner', consentNoticeVersion: 'finance-referral-v1'
};

test('normalizes common Indian phone formats without accepting arbitrary prefixes', () => {
  assert.equal(normalizeFinancePhone('+91 98765 43210'), '9876543210');
  assert.equal(normalizeFinancePhone('09876543210'), '9876543210');
  assert.equal(normalizeFinancePhone('19876543210'), '19876543210');
});

test('validates the required finance lead fields and optional email format', () => {
  const values = {
    fullName: 'Asha Shah', mobile: '+91 98765 43210', email: 'asha@example.in',
    preferredContactMethod: 'WhatsApp', leadSource: 'Direct enquiry',
    propertyCategory: 'Flat', transactionType: 'New purchase', propertyCity: 'Pune',
    propertyStatus: 'Searching', loanCategory: 'Home Loan', desiredLoanAmount: '4500000',
    employmentCategory: 'Salaried', consentStatus: 'not_obtained'
  };
  assert.deepEqual(validateFinanceLead(values), {});
  assert.equal(validateFinanceLead({ ...values, email: 'not-an-email' }).email, 'Enter a valid email address.');
  assert.equal(validateFinanceLead({ ...values, mobile: '12345678901' }).mobile, 'Enter a valid 10-digit Indian mobile number.');
});

test('partner referral requires consent purpose, version and a timestamp', () => {
  assert.equal(canReferFinanceLead(consentedLead), true);
  assert.equal(canReferFinanceLead({ ...consentedLead, consentStatus: 'revoked' }), false);
  assert.equal(canReferFinanceLead({ ...consentedLead, consentNoticeVersion: '' }), false);
  assert.equal(canTransitionFinanceLead('Qualified', 'Referred to Partner', { ...consentedLead, consentStatus: 'not_obtained' }), false);
  assert.equal(canTransitionFinanceLead('Qualified', 'Referred to Partner', consentedLead), true);
  assert.equal(canTransitionFinanceLead('Disbursed', 'Qualified', consentedLead), false);
});

test('application pipeline prevents backwards movement after disbursal', () => {
  assert.equal(canTransitionFinanceApplication('Referred', 'Application Submitted'), true);
  assert.equal(canTransitionFinanceApplication('Under Review', 'Approved'), true);
  assert.equal(canTransitionFinanceApplication('Disbursed', 'Under Review'), false);
});

test('follow-up buckets account for today, overdue, upcoming, and completed states', () => {
  const now = new Date('2026-10-20T12:00:00');
  assert.equal(getFollowUpBucket({ followUpAt: new Date('2026-10-20T09:00:00') }, now), 'Today');
  assert.equal(getFollowUpBucket({ followUpAt: new Date('2026-10-19T23:59:00') }, now), 'Overdue');
  assert.equal(getFollowUpBucket({ followUpAt: new Date('2026-10-21T08:00:00') }, now), 'Upcoming');
  assert.equal(getFollowUpBucket({ completed: true, followUpAt: new Date('2026-10-19T08:00:00') }, now), 'Completed');
});

test('commission estimate uses only a matching effective term and confirmed disbursal', () => {
  const app = { status: 'Disbursed', disbursalConfirmed: true, disbursalAmount: 5000000,
    partnerId: 'p1', loanCategory: 'Home Loan', disbursalConfirmedAt: new Date('2026-06-01T12:00:00') };
  const terms = [
    { partnerId: 'p1', loanCategory: 'Home Loan', basis: 'percentage', ratePercent: 0.5, effectiveFrom: '2026-01-01', effectiveTo: '2026-12-31' },
    { partnerId: 'p2', loanCategory: 'Home Loan', basis: 'percentage', ratePercent: 1, effectiveFrom: '2026-01-01', effectiveTo: '' }
  ];
  assert.equal(estimateCommission(app, terms), 25000);
  assert.equal(estimateCommission({ ...app, disbursalConfirmed: false }, terms), null);
  assert.equal(estimateCommission({ ...app, partnerId: 'unknown' }, terms), null);
});

test('dashboard values are derived from owned records and separate expected from confirmed payouts', () => {
  const metrics = deriveFinanceMetrics({
    now: new Date('2026-10-20T12:00:00'),
    leads: [{ status: 'New' }, { status: 'Contacted' }, { status: 'Qualified' }],
    followUps: [{ followUpAt: new Date('2026-10-20T11:00:00'), completed: false }],
    applications: [
      { id: 'a1', status: 'Application Submitted' },
      { id: 'a2', status: 'Disbursed', disbursalConfirmed: true, disbursalAmount: 1000000, partnerId: 'p', loanCategory: 'Home Loan', disbursalConfirmedAt: new Date('2026-06-01') }
    ],
    commissionTerms: [{ partnerId: 'p', loanCategory: 'Any', basis: 'fixed', fixedPayout: 5000, effectiveFrom: '2026-01-01', effectiveTo: '' }],
    commissionRecords: [{ applicationId: 'a2', paymentStatus: 'Confirmed', confirmedCommission: 4500 }]
  });
  assert.equal(metrics.totalLeads, 3);
  assert.equal(metrics.newLeads, 1);
  assert.equal(metrics.contacted, 1);
  assert.equal(metrics.qualified, 1);
  assert.equal(metrics.applicationsSubmitted, 1);
  assert.equal(metrics.loansDisbursed, 1);
  assert.equal(metrics.followUpsDueToday, 1);
  assert.equal(metrics.expectedCommission, 0);
  assert.equal(metrics.earnedCommission, 4500);
});
