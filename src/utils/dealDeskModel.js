/**
 * Zinoo DealDesk Model & Utilities
 * Business logic, enums, and calculations for property deal and commission management
 */

import { formatIndianCurrency } from './formatIndian.js';

// Deal Statuses
export const DEAL_STATUSES = Object.freeze([
  { key: 'New', label: 'New', color: 'blue', bg: '#eff6ff', border: '#bfdbfe', text: '#1d4ed8' },
  { key: 'Booking Confirmed', label: 'Booking Confirmed', color: 'amber', bg: '#fffbeb', border: '#fde68a', text: '#b45309' },
  { key: 'Under Registration', label: 'Under Registration', color: 'purple', bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce' },
  { key: 'Registered', label: 'Registered', color: 'green', bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d' },
  { key: 'Handover Complete', label: 'Handover Complete', color: 'green', bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d' },
  { key: 'Cancelled', label: 'Cancelled', color: 'rose', bg: '#fff1f2', border: '#fecdd3', text: '#be123c' }
]);

// Commission Statuses
export const COMMISSION_STATUSES = Object.freeze([
  { key: 'Not Eligible', label: 'Not Eligible', color: 'neutral', bg: '#f8fafc', border: '#e2e8f0', text: '#64748b' },
  { key: 'Awaiting Trigger', label: 'Awaiting Trigger', color: 'amber', bg: '#fffbeb', border: '#fde68a', text: '#b45309' },
  { key: 'Earned', label: 'Earned', color: 'blue', bg: '#eff6ff', border: '#bfdbfe', text: '#1d4ed8' },
  { key: 'Pending Confirmation', label: 'Pending Confirmation', color: 'purple', bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce' },
  { key: 'Confirmed', label: 'Confirmed', color: 'green', bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d' },
  { key: 'Partially Collected', label: 'Partially Collected', color: 'amber', bg: '#fffbeb', border: '#fde68a', text: '#b45309' },
  { key: 'Fully Collected', label: 'Fully Collected', color: 'green', bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d' },
  { key: 'Reversed', label: 'Reversed', color: 'rose', bg: '#fff1f2', border: '#fecdd3', text: '#be123c' }
]);

// Agreement Types
export const AGREEMENT_TYPES = Object.freeze([
  'Exclusive',
  'Non-exclusive',
  'Project-specific'
]);

// Commission Structures
export const COMMISSION_STRUCTURES = Object.freeze([
  'Percentage',
  'Fixed',
  'Tiered'
]);

// Agreement Statuses
export const AGREEMENT_STATUSES = Object.freeze([
  'Draft',
  'Active',
  'Expired',
  'Terminated'
]);

// Commission Triggers
export const COMMISSION_TRIGGERS = Object.freeze([
  'Booking',
  'Registration',
  'Handover',
  'Full Payment',
  'Custom Milestone'
]);

// Payment Methods
export const PAYMENT_METHODS = Object.freeze([
  'Cash',
  'Bank Transfer',
  'UPI',
  'Cheque',
  'Other'
]);

// Payment Statuses
export const PAYMENT_STATUSES = Object.freeze([
  { key: 'Recorded', label: 'Recorded', color: 'blue', bg: '#eff6ff', border: '#bfdbfe', text: '#1d4ed8' },
  { key: 'Pending Verification', label: 'Pending Verification', color: 'amber', bg: '#fffbeb', border: '#fde68a', text: '#b45309' },
  { key: 'Verified', label: 'Verified', color: 'green', bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d' },
  { key: 'Rejected', label: 'Rejected', color: 'rose', bg: '#fff1f2', border: '#fecdd3', text: '#be123c' },
  { key: 'Reversed', label: 'Reversed', color: 'rose', bg: '#fff1f2', border: '#fecdd3', text: '#be123c' }
]);

// Invoice Statuses
export const INVOICE_STATUSES = Object.freeze([
  { key: 'Not Invoiced', label: 'Not Invoiced', color: 'neutral', bg: '#f8fafc', border: '#e2e8f0', text: '#64748b' },
  { key: 'Draft', label: 'Draft', color: 'amber', bg: '#fffbeb', border: '#fde68a', text: '#b45309' },
  { key: 'Issued', label: 'Issued', color: 'blue', bg: '#eff6ff', border: '#bfdbfe', text: '#1d4ed8' },
  { key: 'Partially Paid', label: 'Partially Paid', color: 'purple', bg: '#faf5ff', border: '#e9d5ff', text: '#7e22ce' },
  { key: 'Paid', label: 'Paid', color: 'green', bg: '#f0fdf4', border: '#bbf7d0', text: '#15803d' },
  { key: 'Cancelled', label: 'Cancelled', color: 'rose', bg: '#fff1f2', border: '#fecdd3', text: '#be123c' }
]);

// Document Types
export const DOCUMENT_TYPES = Object.freeze([
  'Booking Receipt',
  'Registration Document',
  'Sale Deed',
  'Agreement',
  'Invoice',
  'Receipt',
  'TDS Certificate',
  'Other'
]);

// Document Categories
export const DOCUMENT_CATEGORIES = Object.freeze([
  'Financial',
  'Legal',
  'Other'
]);

/**
 * Generate deal number
 */
export function generateDealNumber() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const random = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `DL-${year}${month}-${random}`;
}

/**
 * Generate agreement number
 */
export function generateAgreementNumber() {
  const now = new Date();
  const year = now.getFullYear();
  const random = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `BA-${year}-${random}`;
}

/**
 * Generate payment number
 */
export function generatePaymentNumber() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const random = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `PAY-${year}${month}-${random}`;
}

/**
 * Generate invoice number
 */
export function generateInvoiceNumber() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const random = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `INV-${year}${month}-${random}`;
}

/**
 * Calculate commission based on agreement
 * Returns gross commission amount
 */
export function calculateCommission(transactionValue, agreement, projectId = null) {
  if (!transactionValue || !agreement) return 0;

  const value = Number(transactionValue) || 0;
  
  // Check for project-specific rate
  if (projectId && agreement.projectSpecificRates) {
    const projectRate = agreement.projectSpecificRates.find(
      (rate) => rate.projectId === projectId
    );
    if (projectRate && projectRate.ratePercent != null) {
      return (value * projectRate.ratePercent) / 100;
    }
  }

  // Use default commission rate
  if (agreement.commissionStructure === 'Percentage' && agreement.defaultCommissionPercent != null) {
    return (value * agreement.defaultCommissionPercent) / 100;
  }

  if (agreement.commissionStructure === 'Fixed' && agreement.fixedAmount != null) {
    return agreement.fixedAmount;
  }

  // Tiered calculation (simplified for Phase 1)
  if (agreement.commissionStructure === 'Tiered' && agreement.tiers) {
    // Implement tiered logic in Phase 2
    return 0;
  }

  return 0;
}

/**
 * Validate deal status transition
 */
export function canTransitionDealStatus(fromStatus, toStatus) {
  const transitions = {
    'New': ['Booking Confirmed', 'Cancelled'],
    'Booking Confirmed': ['Under Registration', 'Cancelled'],
    'Under Registration': ['Registered', 'Cancelled'],
    'Registered': ['Handover Complete', 'Cancelled'],
    'Handover Complete': [],
    'Cancelled': []
  };

  if (fromStatus === toStatus) return true;
  const allowed = transitions[fromStatus] || [];
  return allowed.includes(toStatus);
}

/**
 * Validate commission status transition
 */
export function canTransitionCommissionStatus(fromStatus, toStatus) {
  const transitions = {
    'Not Eligible': ['Awaiting Trigger'],
    'Awaiting Trigger': ['Earned', 'Not Eligible'],
    'Earned': ['Pending Confirmation', 'Reversed'],
    'Pending Confirmation': ['Confirmed', 'Reversed'],
    'Confirmed': ['Partially Collected', 'Fully Collected', 'Reversed'],
    'Partially Collected': ['Fully Collected', 'Reversed'],
    'Fully Collected': ['Reversed'],
    'Reversed': []
  };

  if (fromStatus === toStatus) return true;
  const allowed = transitions[fromStatus] || [];
  return allowed.includes(toStatus);
}

/**
 * Format deal value for display
 */
export function formatDealValue(value) {
  return formatIndianCurrency(value);
}

/**
 * Calculate deal desk metrics
 */
export function getDealDeskMetrics(deals = [], commissionRecords = [], payments = []) {
  const totalDeals = deals.length;
  const dealsThisMonth = deals.filter((deal) => {
    const dealDate = deal.createdAt?.toDate?.() || new Date(deal.createdAt);
    const now = new Date();
    return dealDate.getMonth() === now.getMonth() && dealDate.getFullYear() === now.getFullYear();
  }).length;

  const dealsByStatus = {};
  DEAL_STATUSES.forEach((status) => {
    dealsByStatus[status.key] = deals.filter((deal) => deal.status === status.key).length;
  });

  const totalTransactionValue = deals.reduce((sum, deal) => sum + (deal.finalDealValue || 0), 0);

  // Commission metrics
  const totalCommissionEarned = commissionRecords
    .filter((record) => record.commissionStatus === 'Earned' || record.commissionStatus === 'Confirmed' || record.commissionStatus === 'Partially Collected' || record.commissionStatus === 'Fully Collected')
    .reduce((sum, record) => sum + (record.confirmedCommission || record.calculatedCommission || 0), 0);

  const totalCommissionConfirmed = commissionRecords
    .filter((record) => record.commissionStatus === 'Confirmed' || record.commissionStatus === 'Partially Collected' || record.commissionStatus === 'Fully Collected')
    .reduce((sum, record) => sum + (record.confirmedCommission || 0), 0);

  const totalCommissionCollected = payments
    .filter((payment) => payment.status === 'Verified')
    .reduce((sum, payment) => sum + (payment.netAmountReceived || 0), 0);

  const totalTDS = payments
    .filter((payment) => payment.status === 'Verified')
    .reduce((sum, payment) => sum + (payment.tdsDeducted || 0), 0);

  const totalCommissionOutstanding = totalCommissionConfirmed - totalCommissionCollected;

  return {
    totalDeals,
    dealsThisMonth,
    dealsByStatus,
    totalTransactionValue,
    totalCommissionEarned,
    totalCommissionConfirmed,
    totalCommissionCollected,
    totalTDS,
    totalCommissionOutstanding
  };
}

/**
 * Create audit event record
 */
export function createDealAuditEvent({
  dealId,
  actorId,
  actorName,
  action,
  entityId = null,
  entityType = null,
  previousValue = null,
  newValue = null,
  reason = null,
  details = {}
}) {
  return {
    dealId,
    actorId,
    actorName,
    action,
    entityId,
    entityType,
    previousValue,
    newValue,
    reason,
    details,
    createdAt: new Date().toISOString()
  };
}

/**
 * Get deal status from enum
 */
export function getDealStatusObj(status) {
  return DEAL_STATUSES.find((s) => s.key === status) || DEAL_STATUSES[0];
}

/**
 * Get commission status from enum
 */
export function getCommissionStatusObj(status) {
  return COMMISSION_STATUSES.find((s) => s.key === status) || COMMISSION_STATUSES[0];
}

/**
 * Check if deal is active (not cancelled)
 */
export function isDealActive(deal) {
  return deal && deal.status !== 'Cancelled';
}

/**
 * Check if commission is collectable
 */
export function isCommissionCollectable(record) {
  return record && ['Confirmed', 'Partially Collected'].includes(record.commissionStatus);
}

/**
 * Calculate net amount after TDS
 */
export function calculateNetAmount(grossAmount, tdsPercent = 0) {
  const gross = Number(grossAmount) || 0;
  const tds = (gross * tdsPercent) / 100;
  return gross - tds;
}
