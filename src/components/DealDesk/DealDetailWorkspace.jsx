import React, { useState } from 'react';
import {
  ArrowLeft,
  Building2,
  User,
  IndianRupee,
  Calendar,
  FileText,
  CheckCircle2,
  XCircle,
  Clock,
  MapPin,
  Phone,
  Mail
} from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebaseConfig';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../../firebaseConfig';
import {
  DEAL_STATUSES,
  COMMISSION_STATUSES,
  formatDealValue,
  getDealStatusObj,
  getCommissionStatusObj
} from '../../utils/dealDeskModel';

const formatIndianDate = (value) => {
  if (!value) return '—';
  const date = value?.toDate?.() || (value ? new Date(value) : null);
  return date && !Number.isNaN(date.valueOf())
    ? date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—';
};

export default function DealDetailWorkspace({ deal, projects, user, onBack, onSuccess, onError }) {
  const [updating, setUpdating] = useState(false);
  const [newStatus, setNewStatus] = useState('');
  const [showStatusModal, setShowStatusModal] = useState(false);

  if (!deal) return null;

  const statusObj = getDealStatusObj(deal.status);
  const commissionObj = getCommissionStatusObj(deal.commissionStatus);

  const handleStatusChange = async () => {
    if (!newStatus) return;
    setUpdating(true);
    try {
      const updateStatusFunc = httpsCallable(functions, 'updateDealStatus');
      await updateStatusFunc({
        dealId: deal.id,
        newStatus,
        reason: ''
      });
      onSuccess('Deal status updated successfully.');
      setShowStatusModal(false);
      setNewStatus('');
    } catch (error) {
      onError(error.message || 'Failed to update deal status.');
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="admin-panel-section">
      <button
        type="button"
        className="finance-button secondary"
        onClick={onBack}
        style={{ marginBottom: '16px' }}
      >
        <ArrowLeft size={16} style={{ marginRight: '8px' }} />
        Back to Deals
      </button>

      <div className="admin-panel-stack">
        {/* Deal Header */}
        <div className="admin-panel-section" style={{ marginBottom: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <h1 style={{ marginBottom: '8px' }}>{deal.dealNumber}</h1>
              <p style={{ color: 'var(--ds-text-secondary)', fontSize: '14px' }}>
                Created on {formatIndianDate(deal.createdAt)}
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <span style={{
                padding: '8px 16px',
                borderRadius: 'var(--ds-radius-small)',
                fontSize: '14px',
                fontWeight: '500',
                backgroundColor: statusObj.bg,
                color: statusObj.text,
                border: `1px solid ${statusObj.border}`
              }}>
                {statusObj.label}
              </span>
              <button
                type="button"
                onClick={() => setShowStatusModal(true)}
                style={{
                  padding: '8px 16px',
                  borderRadius: 'var(--ds-radius-small)',
                  border: '1px solid var(--ds-border)',
                  backgroundColor: 'var(--ds-white)',
                  fontSize: '14px',
                  cursor: 'pointer'
                }}
              >
                Change Status
              </button>
            </div>
          </div>
        </div>

        {/* Deal Information */}
        <div className="admin-panel-section" style={{ marginBottom: '16px' }}>
          <h2 style={{ marginBottom: '16px', fontSize: '18px' }}>Deal Information</h2>
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', 
            gap: '16px' 
          }}>
            <div>
              <label style={{ fontSize: '12px', color: 'var(--ds-text-secondary)', display: 'block', marginBottom: '4px' }}>
                Buyer
              </label>
              <div style={{ fontSize: '14px', fontWeight: '500' }}>{deal.buyerName}</div>
              <div style={{ fontSize: '13px', color: 'var(--ds-text-secondary)', marginTop: '4px' }}>
                <Phone size={14} style={{ marginRight: '4px', verticalAlign: 'middle' }} />
                {deal.buyerPhone}
              </div>
              {deal.buyerEmail && (
                <div style={{ fontSize: '13px', color: 'var(--ds-text-secondary)', marginTop: '4px' }}>
                  <Mail size={14} style={{ marginRight: '4px', verticalAlign: 'middle' }} />
                  {deal.buyerEmail}
                </div>
              )}
            </div>
            <div>
              <label style={{ fontSize: '12px', color: 'var(--ds-text-secondary)', display: 'block', marginBottom: '4px' }}>
                Project
              </label>
              <div style={{ fontSize: '14px', fontWeight: '500' }}>{deal.projectName}</div>
            </div>
            <div>
              <label style={{ fontSize: '12px', color: 'var(--ds-text-secondary)', display: 'block', marginBottom: '4px' }}>
                Developer
              </label>
              <div style={{ fontSize: '14px', fontWeight: '500' }}>{deal.developerName}</div>
            </div>
            <div>
              <label style={{ fontSize: '12px', color: 'var(--ds-text-secondary)', display: 'block', marginBottom: '4px' }}>
                Deal Value
              </label>
              <div style={{ fontSize: '18px', fontWeight: '700', color: 'var(--ds-trust)' }}>
                {formatDealValue(deal.finalDealValue)}
              </div>
            </div>
            {deal.plotSize && (
              <div>
                <label style={{ fontSize: '12px', color: 'var(--ds-text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Plot Size
                </label>
                <div style={{ fontSize: '14px' }}>{deal.plotSize}</div>
              </div>
            )}
            {deal.plotNumber && (
              <div>
                <label style={{ fontSize: '12px', color: 'var(--ds-text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Plot Number
                </label>
                <div style={{ fontSize: '14px' }}>{deal.plotNumber}</div>
              </div>
            )}
          </div>
        </div>

        {/* Financial Information */}
        <div className="admin-panel-section" style={{ marginBottom: '16px' }}>
          <h2 style={{ marginBottom: '16px', fontSize: '18px' }}>Financial Information</h2>
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', 
            gap: '16px' 
          }}>
            {deal.bookingAmount && (
              <div>
                <label style={{ fontSize: '12px', color: 'var(--ds-text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Booking Amount
                </label>
                <div style={{ fontSize: '14px', fontWeight: '500' }}>
                  {formatDealValue(deal.bookingAmount)}
                </div>
                {deal.bookingDate && (
                  <div style={{ fontSize: '13px', color: 'var(--ds-text-secondary)', marginTop: '4px' }}>
                  <Calendar size={14} style={{ marginRight: '4px', verticalAlign: 'middle' }} />
                  {formatIndianDate(deal.bookingDate)}
                </div>
                )}
              </div>
            )}
            {deal.registrationAmount && (
              <div>
                <label style={{ fontSize: '12px', color: 'var(--ds-text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Registration Amount
                </label>
                <div style={{ fontSize: '14px', fontWeight: '500' }}>
                  {formatDealValue(deal.registrationAmount)}
                </div>
                {deal.registrationDate && (
                  <div style={{ fontSize: '13px', color: 'var(--ds-text-secondary)', marginTop: '4px' }}>
                    <Calendar size={14} style={{ marginRight: '4px', verticalAlign: 'middle' }} />
                    {formatIndianDate(deal.registrationDate)}
                  </div>
                )}
              </div>
            )}
            <div>
              <label style={{ fontSize: '12px', color: 'var(--ds-text-secondary)', display: 'block', marginBottom: '4px' }}>
                Commission
              </label>
              <div style={{ fontSize: '18px', fontWeight: '700', color: 'var(--ds-cashback)' }}>
                {deal.commissionAmount ? formatDealValue(deal.commissionAmount) : '—'}
              </div>
              {deal.commissionPercent && (
                <div style={{ fontSize: '13px', color: 'var(--ds-text-secondary)', marginTop: '4px' }}>
                  {deal.commissionPercent}% of deal value
                </div>
              )}
            </div>
            <div>
              <label style={{ fontSize: '12px', color: 'var(--ds-text-secondary)', display: 'block', marginBottom: '4px' }}>
                Commission Status
              </label>
              <span style={{
                padding: '4px 8px',
                borderRadius: 'var(--ds-radius-small)',
                fontSize: '13px',
                fontWeight: '500',
                backgroundColor: commissionObj.bg,
                color: commissionObj.text,
                border: `1px solid ${commissionObj.border}`
              }}>
                {commissionObj.label}
              </span>
            </div>
            {deal.commissionPaidAmount > 0 && (
              <div>
                <label style={{ fontSize: '12px', color: 'var(--ds-text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Commission Collected
                </label>
                <div style={{ fontSize: '14px', fontWeight: '500' }}>
                  {formatDealValue(deal.commissionPaidAmount)}
                </div>
                {deal.commissionPaidDate && (
                  <div style={{ fontSize: '13px', color: 'var(--ds-text-secondary)', marginTop: '4px' }}>
                    {formatIndianDate(deal.commissionPaidDate)}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Status History */}
        {deal.statusHistory && deal.statusHistory.length > 0 && (
          <div className="admin-panel-section">
            <h2 style={{ marginBottom: '16px', fontSize: '18px' }}>Status History</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {deal.statusHistory.map((entry, index) => (
                <div 
                  key={index} 
                  style={{ 
                    padding: '12px', 
                    border: '1px solid var(--ds-border)', 
                    borderRadius: 'var(--ds-radius-small)',
                    fontSize: '14px'
                  }}
                >
                  <div style={{ fontWeight: '500' }}>{entry.status}</div>
                  <div style={{ fontSize: '13px', color: 'var(--ds-text-secondary)' }}>
                    {formatIndianDate(entry.timestamp)} • {entry.changedBy}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Status Change Modal */}
      {showStatusModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000
        }}>
          <div style={{
            backgroundColor: 'var(--ds-white)',
            padding: '24px',
            borderRadius: 'var(--ds-radius)',
            maxWidth: '400px',
            width: '90%'
          }}>
            <h3 style={{ marginBottom: '16px' }}>Change Deal Status</h3>
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: 'var(--ds-radius-small)',
                border: '1px solid var(--ds-border)',
                fontSize: '14px',
                marginBottom: '16px'
              }}
            >
              <option value="">Select new status...</option>
              {DEAL_STATUSES.map((status) => (
                <option key={status.key} value={status.key}>{status.label}</option>
              ))}
            </select>
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => {
                  setShowStatusModal(false);
                  setNewStatus('');
                }}
                style={{
                  padding: '8px 16px',
                  borderRadius: 'var(--ds-radius-small)',
                  border: '1px solid var(--ds-border)',
                  backgroundColor: 'var(--ds-white)',
                  fontSize: '14px',
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleStatusChange}
                disabled={!newStatus || updating}
                style={{
                  padding: '8px 16px',
                  borderRadius: 'var(--ds-radius-small)',
                  border: '1px solid var(--ds-trust)',
                  backgroundColor: 'var(--ds-trust)',
                  color: 'var(--ds-white)',
                  fontSize: '14px',
                  cursor: !newStatus || updating ? 'not-allowed' : 'pointer',
                  opacity: !newStatus || updating ? 0.5 : 1
                }}
              >
                {updating ? 'Updating...' : 'Update Status'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
