/**
 * Zinoo DealDesk Cloud Functions
 * Server-side operations for DealDesk
 */

const { HttpsError } = require('firebase-functions/v2/https');

/**
 * Create DealDesk callable function handlers
 */
function createDealDeskHandlers({ db, onCall, HttpsError, callableOptions }) {
  
  /**
   * Convert lead to deal
   */
  const convertLeadToDeal = onCall(callableOptions, async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in to convert lead to deal.');

    const { leadId, dealData } = request.data;

    if (!leadId) throw new HttpsError('invalid-argument', 'Lead ID is required.');
    if (!dealData) throw new HttpsError('invalid-argument', 'Deal data is required.');
    if (!dealData.projectId) throw new HttpsError('invalid-argument', 'Project ID is required.');
    if (!dealData.developerId) throw new HttpsError('invalid-argument', 'Developer ID is required.');
    if (!dealData.finalDealValue) throw new HttpsError('invalid-argument', 'Deal value is required.');

    // Check for existing deal from this lead
    const existingDeals = await db.collection('deals')
      .where('leadId', '==', leadId)
      .get();

    if (!existingDeals.empty) {
      throw new HttpsError('already-exists', 'A deal already exists for this lead.');
    }

    // Verify lead exists
    const leadDoc = await db.collection('leads').doc(leadId).get();
    if (!leadDoc.exists) {
      throw new HttpsError('not-found', 'Lead not found.');
    }

    // Verify project exists
    const projectDoc = await db.collection('projects').doc(dealData.projectId).get();
    if (!projectDoc.exists) {
      throw new HttpsError('not-found', 'Project not found.');
    }

    // Verify developer exists
    const developerDoc = await db.collection('users').doc(dealData.developerId).get();
    if (!developerDoc.exists) {
      throw new HttpsError('not-found', 'Developer not found.');
    }

    // Generate deal number
    const dealNumber = `DL-${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    // Create deal
    const dealRef = db.collection('deals').doc();
    const now = new Date().toISOString();

    const deal = {
      dealNumber,
      leadId,
      leadName: leadDoc.data().name || dealData.buyerName,
      projectId: dealData.projectId,
      projectName: projectDoc.data().name,
      developerId: dealData.developerId,
      developerName: developerDoc.data().displayName || developerDoc.data().name,
      buyerUserId: leadDoc.data().userId || null,
      buyerName: dealData.buyerName,
      buyerPhone: dealData.buyerPhone,
      buyerEmail: dealData.buyerEmail || null,
      finalDealValue: Number(dealData.finalDealValue),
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
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      closedAt: null,
      closedBy: null
    };

    // Create audit event
    const auditRef = db.collection('dealAuditEvents').doc();
    const auditEvent = {
      dealId: dealRef.id,
      actorId: uid,
      actorName: dealData.createdByName,
      action: 'deal_created',
      entityId: leadId,
      entityType: 'lead',
      details: {
        dealNumber,
        projectName: projectDoc.data().name,
        dealValue: dealData.finalDealValue
      },
      createdAt: FieldValue.serverTimestamp()
    };

    await db.runTransaction(async (transaction) => {
      transaction.set(dealRef, deal);
      transaction.set(auditRef, auditEvent);

      // Update lead with dealId
      transaction.update(db.collection('leads').doc(leadId), {
        dealId: dealRef.id,
        dealStatus: 'New',
        convertedToDealAt: FieldValue.serverTimestamp()
      });
    });

    return { dealId: dealRef.id, dealNumber };
  });

  /**
   * Update deal status
   */
  const updateDealStatus = onCall(callableOptions, async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in to update deal status.');

    const { dealId, newStatus, reason } = request.data;

    if (!dealId) throw new HttpsError('invalid-argument', 'Deal ID is required.');
    if (!newStatus) throw new HttpsError('invalid-argument', 'New status is required.');

    const validStatuses = ['New', 'Booking Confirmed', 'Under Registration', 'Registered', 'Handover Complete', 'Cancelled'];
    if (!validStatuses.includes(newStatus)) {
      throw new HttpsError('invalid-argument', 'Invalid deal status.');
    }

    const dealDoc = await db.collection('deals').doc(dealId).get();
    if (!dealDoc.exists) {
      throw new HttpsError('not-found', 'Deal not found.');
    }

    const currentStatus = dealDoc.data().status;

    // Validate transition
    const transitions = {
      'New': ['Booking Confirmed', 'Cancelled'],
      'Booking Confirmed': ['Under Registration', 'Cancelled'],
      'Under Registration': ['Registered', 'Cancelled'],
      'Registered': ['Handover Complete', 'Cancelled'],
      'Handover Complete': [],
      'Cancelled': []
    };

    if (currentStatus !== newStatus && !transitions[currentStatus]?.includes(newStatus)) {
      throw new HttpsError('failed-precondition', `Cannot transition from ${currentStatus} to ${newStatus}.`);
    }

    const now = new Date().toISOString();
    const statusHistory = dealDoc.data().statusHistory || [];
    const updateData = {
      status: newStatus,
      statusHistory: [
        ...statusHistory,
        { status: newStatus, timestamp: now, changedBy: request.auth.token.name || 'Admin' }
      ],
      updatedAt: FieldValue.serverTimestamp()
    };

    if (newStatus === 'Cancelled') {
      updateData.cancellationReason = reason || null;
    }

    if (newStatus === 'Handover Complete') {
      updateData.actualHandoverDate = FieldValue.serverTimestamp();
      updateData.closedAt = FieldValue.serverTimestamp();
      updateData.closedBy = uid;
    }

    // Create audit event
    const auditRef = db.collection('dealAuditEvents').doc();
    const auditEvent = {
      dealId,
      actorId: uid,
      actorName: request.auth.token.name || 'Admin',
      action: 'status_changed',
      previousValue: currentStatus,
      newValue: newStatus,
      reason,
      createdAt: FieldValue.serverTimestamp()
    };

    await db.runTransaction(async (transaction) => {
      transaction.update(db.collection('deals').doc(dealId), updateData);
      transaction.set(auditRef, auditEvent);
    });

    return { success: true };
  });

  /**
   * Calculate commission (server-side validation)
   */
  const calculateDealCommission = onCall(callableOptions, async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in to calculate commission.');

    const { dealId } = request.data;

    if (!dealId) throw new HttpsError('invalid-argument', 'Deal ID is required.');

    const dealDoc = await db.collection('deals').doc(dealId).get();
    if (!dealDoc.exists) {
      throw new HttpsError('not-found', 'Deal not found.');
    }

    const deal = dealDoc.data();

    if (!deal.brokerageAgreementId) {
      throw new HttpsError('failed-precondition', 'No brokerage agreement linked to this deal.');
    }

    const agreementDoc = await db.collection('brokerageAgreements').doc(deal.brokerageAgreementId).get();
    if (!agreementDoc.exists) {
      throw new HttpsError('not-found', 'Brokerage agreement not found.');
    }

    const agreement = agreementDoc.data();
    const transactionValue = Number(deal.finalDealValue) || 0;

    // Calculate commission
    let commission = 0;
    let commissionPercent = 0;

    // Check for project-specific rate
    if (deal.projectId && agreement.projectSpecificRates) {
      const projectRate = agreement.projectSpecificRates.find(
        (rate) => rate.projectId === deal.projectId
      );
      if (projectRate && projectRate.ratePercent != null) {
        commission = (transactionValue * projectRate.ratePercent) / 100;
        commissionPercent = projectRate.ratePercent;
      }
    }

    // Use default rate
    if (commission === 0 && agreement.defaultCommissionPercent != null) {
      commission = (transactionValue * agreement.defaultCommissionPercent) / 100;
      commissionPercent = agreement.defaultCommissionPercent;
    }

    return {
      commission,
      commissionPercent,
      transactionValue,
      agreementNumber: agreement.agreementNumber
    };
  });

  return {
    convertLeadToDeal,
    updateDealStatus,
    calculateDealCommission
  };
}

module.exports = { createDealDeskHandlers };
