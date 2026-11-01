/**
 * Zinoo DealDesk Service
 * Service layer for DealDesk operations
 */

import {
  collection,
  doc,
  getDoc,
  addDoc,
  updateDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  runTransaction,
  getDocs
} from 'firebase/firestore';
import { db } from '../firebaseConfig';
import {
  generateDealNumber,
  generateAgreementNumber,
  generatePaymentNumber,
  generateInvoiceNumber,
  calculateCommission,
  canTransitionDealStatus,
  canTransitionCommissionStatus,
  createDealAuditEvent,
  getDealDeskMetrics
} from '../utils/dealDeskModel';

const DEAL_COLLECTION = 'deals';
const AGREEMENT_COLLECTION = 'brokerageAgreements';
const COMMISSION_COLLECTION = 'dealCommissionRecords';
const PAYMENT_COLLECTION = 'dealPayments';
const INVOICE_COLLECTION = 'dealInvoices';
const DOCUMENT_COLLECTION = 'dealDocuments';
const AUDIT_COLLECTION = 'dealAuditEvents';

/**
 * Subscribe to DealDesk data
 */
export function subscribeDealDesk(onChange, onError) {
  const initial = {
    deals: [],
    agreements: [],
    commissionRecords: [],
    payments: [],
    invoices: [],
    documents: [],
    auditEvents: []
  };
  const state = { ...initial };
  const unsubs = [];

  const subscriptions = [
    ['deals', DEAL_COLLECTION, 'createdAt', 'desc'],
    ['agreements', AGREEMENT_COLLECTION, 'createdAt', 'desc'],
    ['commissionRecords', COMMISSION_COLLECTION, 'createdAt', 'desc'],
    ['payments', PAYMENT_COLLECTION, 'paymentDate', 'desc'],
    ['invoices', INVOICE_COLLECTION, 'invoiceDate', 'desc'],
    ['documents', DOCUMENT_COLLECTION, 'uploadedAt', 'desc'],
    ['auditEvents', AUDIT_COLLECTION, 'createdAt', 'desc', 100]
  ];

  subscriptions.forEach(([key, collectionName, sortField, direction, maxItems]) => {
    const constraints = [orderBy(sortField, direction)];
    if (maxItems) constraints.push(limit(maxItems));
    unsubs.push(onSnapshot(query(collection(db, collectionName), ...constraints),
      (snapshot) => {
        state[key] = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        onChange({ ...state });
      },
      () => onError('DealDesk data could not be loaded. Check your connection.')
    ));
  });

  return () => unsubs.forEach((unsubscribe) => unsubscribe());
}

/**
 * Create a new deal
 */
export async function createDeal(uid, dealData) {
  const dealRef = doc(collection(db, DEAL_COLLECTION));
  const auditRef = doc(collection(db, AUDIT_COLLECTION));

  const dealNumber = generateDealNumber();
  const now = new Date().toISOString();

  const deal = {
    dealNumber,
    leadId: dealData.leadId,
    leadName: dealData.leadName,
    projectId: dealData.projectId,
    projectName: dealData.projectName,
    developerId: dealData.developerId,
    developerName: dealData.developerName,
    buyerUserId: dealData.buyerUserId || null,
    buyerName: dealData.buyerName,
    buyerPhone: dealData.buyerPhone,
    buyerEmail: dealData.buyerEmail || null,
    finalDealValue: Number(dealData.finalDealValue) || 0,
    plotSize: dealData.plotSize || null,
    plotNumber: dealData.plotNumber || null,
    bookingAmount: dealData.bookingAmount ? Number(dealData.bookingAmount) : null,
    registrationAmount: dealData.registrationAmount ? Number(dealData.registrationAmount) : null,
    bookingDate: dealData.bookingDate || null,
    registrationDate: dealData.registrationDate || null,
    expectedHandoverDate: dealData.expectedHandoverDate || null,
    actualHandoverDate: null,
    commissionPercent: dealData.commissionPercent ? Number(dealData.commissionPercent) : null,
    commissionAmount: dealData.commissionAmount ? Number(dealData.commissionAmount) : null,
    commissionStatus: 'Awaiting Trigger',
    commissionPaidAmount: 0,
    commissionPaidDate: null,
    brokerageAgreementId: dealData.brokerageAgreementId || null,
    brokerageAgreementSnapshot: dealData.brokerageAgreementSnapshot || null,
    status: 'New',
    statusHistory: [{ status: 'New', timestamp: now, changedBy: dealData.createdByName }],
    cancellationReason: null,
    bookingReceiptUrl: null,
    registrationDocumentUrl: null,
    saleDeedUrl: null,
    otherDocuments: [],
    assignedAgentId: dealData.assignedAgentId || null,
    assignedAgentName: dealData.assignedAgentName || null,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    closedAt: null,
    closedBy: null
  };

  const auditEvent = createDealAuditEvent({
    dealId: dealRef.id,
    actorId: uid,
    actorName: dealData.createdByName,
    action: 'deal_created',
    entityId: dealData.leadId,
    entityType: 'lead',
    details: {
      dealNumber,
      projectName: dealData.projectName,
      dealValue: dealData.finalDealValue
    }
  });

  await runTransaction(db, async (transaction) => {
    transaction.set(dealRef, deal);
    transaction.set(auditRef, auditEvent);

    // Update lead with dealId
    if (dealData.leadId) {
      const leadRef = doc(db, 'leads', dealData.leadId);
      const leadDoc = await transaction.get(leadRef);
      if (leadDoc.exists()) {
        transaction.update(leadRef, {
          dealId: dealRef.id,
          dealStatus: 'New',
          convertedToDealAt: serverTimestamp()
        });
      }
    }
  });

  return { id: dealRef.id, ...deal };
}

/**
 * Update deal
 */
export async function updateDeal(uid, dealId, updates, actorName) {
  const dealRef = doc(db, DEAL_COLLECTION, dealId);
  const auditRef = doc(collection(db, AUDIT_COLLECTION));

  const now = new Date().toISOString();
  const updateData = {
    ...updates,
    updatedAt: serverTimestamp()
  };

  // Add status change to history if status changed
  if (updates.status) {
    const dealDoc = await getDoc(dealRef);
    if (dealDoc.exists()) {
      const currentStatus = dealDoc.data().status;
      if (currentStatus !== updates.status) {
        const statusHistory = dealDoc.data().statusHistory || [];
        updateData.statusHistory = [
          ...statusHistory,
          { status: updates.status, timestamp: now, changedBy: actorName }
        ];
      }
    }
  }

  const auditEvent = createDealAuditEvent({
    dealId,
    actorId: uid,
    actorName,
    action: 'deal_updated',
    details: updates
  });

  await runTransaction(db, async (transaction) => {
    transaction.update(dealRef, updateData);
    transaction.set(auditRef, auditEvent);
  });

  return true;
}

/**
 * Create brokerage agreement
 */
export async function createBrokerageAgreement(uid, agreementData) {
  const agreementRef = doc(collection(db, AGREEMENT_COLLECTION));
  const auditRef = doc(collection(db, AUDIT_COLLECTION));

  const agreementNumber = generateAgreementNumber();

  const agreement = {
    agreementNumber,
    developerId: agreementData.developerId,
    developerName: agreementData.developerName,
    developerBusinessName: agreementData.developerBusinessName || null,
    agreementType: agreementData.agreementType,
    startDate: agreementData.startDate,
    endDate: agreementData.endDate || null,
    territory: agreementData.territory || null,
    commissionStructure: agreementData.commissionStructure,
    defaultCommissionPercent: Number(agreementData.defaultCommissionPercent) || 0,
    projectSpecificRates: agreementData.projectSpecificRates || [],
    paymentTerms: agreementData.paymentTerms || null,
    paymentSchedule: agreementData.paymentSchedule || [],
    agreementDocumentUrl: agreementData.agreementDocumentUrl || null,
    agreementStatus: 'Draft',
    specialConditions: agreementData.specialConditions || null,
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  const auditEvent = createDealAuditEvent({
    dealId: null,
    actorId: uid,
    actorName: agreementData.createdByName,
    action: 'agreement_created',
    entityId: agreementRef.id,
    entityType: 'brokerageAgreement',
    details: {
      agreementNumber,
      developerName: agreementData.developerName
    }
  });

  await runTransaction(db, async (transaction) => {
    transaction.set(agreementRef, agreement);
    transaction.set(auditRef, auditEvent);
  });

  return { id: agreementRef.id, ...agreement };
}

/**
 * Calculate and create commission record
 */
export async function createCommissionRecord(uid, dealId, dealData, agreement) {
  const commissionRef = doc(collection(db, COMMISSION_COLLECTION));
  const auditRef = doc(collection(db, AUDIT_COLLECTION));

  const calculatedCommission = calculateCommission(
    dealData.finalDealValue,
    agreement,
    dealData.projectId
  );

  const commission = {
    dealId,
    dealNumber: dealData.dealNumber,
    developerId: dealData.developerId,
    developerName: dealData.developerName,
    projectId: dealData.projectId,
    projectName: dealData.projectName,
    brokerageAgreementId: agreement.id,
    agreementSnapshot: {
      agreementNumber: agreement.agreementNumber,
      commissionStructure: agreement.commissionStructure,
      defaultCommissionPercent: agreement.defaultCommissionPercent,
      projectSpecificRates: agreement.projectSpecificRates,
      commissionTrigger: agreement.commissionTrigger
    },
    commissionTrigger: agreement.commissionTrigger || 'Registration',
    commissionBasis: agreement.commissionStructure,
    transactionValue: Number(dealData.finalDealValue) || 0,
    commissionPercent: agreement.defaultCommissionPercent,
    calculatedCommission,
    confirmedCommission: null,
    commissionStatus: 'Awaiting Trigger',
    invoicedAmount: 0,
    collectedAmount: 0,
    tdsDeducted: 0,
    netCollected: 0,
    adjustmentAmount: 0,
    adjustmentReason: null,
    lastStatusChangeAt: serverTimestamp(),
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  const auditEvent = createDealAuditEvent({
    dealId,
    actorId: uid,
    actorName: dealData.createdByName,
    action: 'commission_calculated',
    entityId: commissionRef.id,
    entityType: 'dealCommissionRecord',
    details: {
      calculatedCommission,
      commissionPercent: agreement.defaultCommissionPercent
    }
  });

  await runTransaction(db, async (transaction) => {
    transaction.set(commissionRef, commission);
    transaction.set(auditRef, auditEvent);
    
    // Update deal with commission amount
    const dealRef = doc(db, DEAL_COLLECTION, dealId);
    transaction.update(dealRef, {
      commissionAmount: calculatedCommission,
      commissionPercent: agreement.defaultCommissionPercent,
      updatedAt: serverTimestamp()
    });
  });

  return { id: commissionRef.id, ...commission };
}

/**
 * Upload deal document
 */
export async function uploadDealDocument(uid, dealId, file, metadata) {
  // This is a placeholder - actual upload should use Firebase Storage
  // For Phase 1, we'll just create the metadata record
  const documentRef = doc(collection(db, DOCUMENT_COLLECTION));

  const document = {
    dealId,
    dealNumber: metadata.dealNumber,
    documentType: metadata.documentType,
    documentName: metadata.documentName || file.name,
    storagePath: `deal-documents/${dealId}/${Date.now()}-${file.name}`,
    downloadUrl: '', // Will be set after actual upload
    contentType: file.type,
    size: file.size,
    uploadedBy: uid,
    uploadedAt: serverTimestamp(),
    category: metadata.category || 'Other'
  };

  await addDoc(collection(db, DOCUMENT_COLLECTION), document);
  return document;
}

/**
 * Get deal by ID
 */
export async function getDeal(dealId) {
  const dealRef = doc(db, DEAL_COLLECTION, dealId);
  const dealDoc = await getDoc(dealRef);
  if (!dealDoc.exists()) return null;
  return { id: dealDoc.id, ...dealDoc.data() };
}

/**
 * Get agreement by ID
 */
export async function getAgreement(agreementId) {
  const agreementRef = doc(db, AGREEMENT_COLLECTION, agreementId);
  const agreementDoc = await getDoc(agreementRef);
  if (!agreementDoc.exists()) return null;
  return { id: agreementDoc.id, ...agreementDoc.data() };
}

/**
 * Check for duplicate deal from lead
 */
export async function checkDuplicateDeal(leadId) {
  const q = query(
    collection(db, DEAL_COLLECTION),
    where('leadId', '==', leadId)
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
}

/**
 * Import getDocs (was missing)
 */
import { getDocs } from 'firebase/firestore';
