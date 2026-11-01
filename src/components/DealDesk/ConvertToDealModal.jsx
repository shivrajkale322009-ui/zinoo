import React, { useState, useEffect } from 'react';
import {
  Building2,
  User,
  IndianRupee,
  Calendar,
  MapPin,
  FileText,
  Check,
  X,
  AlertTriangle
} from 'lucide-react';
import { httpsCallable } from 'firebase/functions';
import { functions } from '../../firebaseConfig';
import { formatIndianCurrency } from '../../utils/formatIndian';
import { normalizeIndianPhone } from '../../utils/crmLeadModel';

export default function ConvertToDealModal({ lead, projects, developers, user, onClose, onSuccess, onError }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  const [formData, setFormData] = useState({
    projectId: lead?.recommendedProjects?.[0]?.projectId || '',
    projectName: lead?.recommendedProjects?.[0]?.projectName || '',
    developerId: '',
    developerName: '',
    finalDealValue: lead?.budgetMin || '',
    plotSize: lead?.plotSize || '',
    plotNumber: '',
    bookingAmount: '',
    registrationAmount: '',
    bookingDate: '',
    registrationDate: '',
    expectedHandoverDate: '',
    commissionPercent: '',
    brokerageAgreementId: ''
  });

  const [duplicateCheck, setDuplicateCheck] = useState(null);
  const [checkingDuplicate, setCheckingDuplicate] = useState(false);

  useEffect(() => {
    // Pre-fill developer from project owner if available
    if (formData.projectId && projects.length > 0) {
      const project = projects.find((p) => p.id === formData.projectId || p.projectId === formData.projectId);
      if (project) {
        const developer = developers.find((d) => d.id === project.ownerId || d.id === project.sellerUid);
        if (developer) {
          setFormData((prev) => ({
            ...prev,
            developerId: developer.id,
            developerName: developer.displayName || developer.name
          }));
        }
      }
    }
  }, [formData.projectId, projects, developers]);

  const handleProjectChange = (e) => {
    const projectId = e.target.value;
    const project = projects.find((p) => p.id === projectId || p.projectId === projectId);
    if (project) {
      const developer = developers.find((d) => d.id === project.ownerId || d.id === project.sellerUid);
      setFormData((prev) => ({
        ...prev,
        projectId,
        projectName: project.name || project.projectName,
        developerId: developer?.id || '',
        developerName: developer?.displayName || developer?.name || ''
      }));
    }
  };

  const checkForDuplicate = async () => {
    if (!lead?.id) return;
    setCheckingDuplicate(true);
    setError('');
    try {
      const checkDuplicateFunc = httpsCallable(functions, 'checkDuplicateDeal');
      const result = await checkDuplicateFunc({ leadId: lead.id });
      if (result.data.exists) {
        setDuplicateCheck(result.data);
      } else {
        setDuplicateCheck(null);
      }
    } catch (err) {
      // Function doesn't exist yet, skip client-side check
      setDuplicateCheck(null);
    } finally {
      setCheckingDuplicate(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!formData.projectId) {
      setError('Please select a project.');
      return;
    }
    if (!formData.developerId) {
      setError('Please select a developer.');
      return;
    }
    if (!formData.finalDealValue || Number(formData.finalDealValue) <= 0) {
      setError('Please enter a valid deal value.');
      return;
    }

    setLoading(true);
    try {
      const convertFunc = httpsCallable(functions, 'convertLeadToDeal');
      const result = await convertFunc({
        leadId: lead.id,
        dealData: {
          ...formData,
          buyerName: lead.name,
          buyerPhone: lead.phone,
          buyerEmail: lead.email || '',
          assignedAgentId: lead.assignedUserId || user?.uid,
          assignedAgentName: lead.assignedUserName || user?.displayName || user?.name,
          createdByName: user?.displayName || user?.name || 'Admin'
        }
      });

      onSuccess(`Deal ${result.data.dealNumber} created successfully!`);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to convert lead to deal.');
    } finally {
      setLoading(false);
    }
  };

  return (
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
        maxWidth: '600px',
        width: '90%',
        maxHeight: '90vh',
        overflowY: 'auto'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
          <h2>Convert to Deal</h2>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '8px'
            }}
          >
            <X size={24} />
          </button>
        </div>

        {duplicateCheck && duplicateCheck.exists && (
          <div style={{
            padding: '12px',
            backgroundColor: '#fef3c7',
            border: '1px solid #f59e0b',
            borderRadius: 'var(--ds-radius-small)',
            marginBottom: '16px',
            fontSize: '14px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <AlertTriangle size={18} />
            <span>A deal already exists for this lead (Deal #{duplicateCheck.dealNumber}). This lead cannot be converted again.</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {/* Lead Information (Read-only) */}
          <div style={{ marginBottom: '16px', padding: '16px', backgroundColor: 'var(--ds-neutral-50)', borderRadius: 'var(--ds-radius)' }}>
            <h3 style={{ fontSize: '14px', marginBottom: '12px' }}>Lead Information</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', fontSize: '14px' }}>
              <div>
                <label style={{ fontSize: '12px', color: 'var(--ds-text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Name
                </label>
                <div>{lead.name}</div>
              </div>
              <div>
                <label style={{ fontSize: '12px', color: 'var(--ds-text-secondary)', display: 'block', marginBottom: '4px' }}>
                  Phone
                </label>
                <div>{lead.phone}</div>
              </div>
            </div>
          </div>

          {/* Project Selection */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ fontSize: '14px', fontWeight: '500', display: 'block', marginBottom: '8px' }}>
              Project *
            </label>
            <select
              value={formData.projectId}
              onChange={handleProjectChange}
              required
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 'var(--ds-radius-small)',
                border: '1px solid var(--ds-border)',
                fontSize: '14px'
              }}
            >
              <option value="">Select project...</option>
              {projects.map((project) => (
                <option key={project.id || project.projectId} value={project.id || project.projectId}>
                  {project.name || project.projectName}
                </option>
              ))}
            </select>
          </div>

          {/* Developer */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ fontSize: '14px', fontWeight: '500', display: 'block', marginBottom: '8px' }}>
              Developer *
            </label>
            <select
              value={formData.developerId}
              onChange={(e) => setFormData({ ...formData, developerId: e.target.value, developerName: developers.find((d) => d.id === e.target.value)?.displayName || developers.find((d) => d.id === e.target.value)?.name || '' })}
              required
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 'var(--ds-radius-small)',
                border: '1px solid var(--ds-border)',
                fontSize: '14px'
              }}
            >
              <option value="">Select developer...</option>
              {developers.map((developer) => (
                <option key={developer.id} value={developer.id}>
                  {developer.displayName || developer.name}
                </option>
              ))}
            </select>
          </div>

          {/* Deal Value */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ fontSize: '14px', fontWeight: '500', display: 'block', marginBottom: '8px' }}>
              Final Deal Value (₹) *
            </label>
            <input
              type="number"
              value={formData.finalDealValue}
              onChange={(e) => setFormData({ ...formData, finalDealValue: e.target.value })}
              required
              min="0"
              step="1000"
              placeholder="e.g., 5000000"
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 'var(--ds-radius-small)',
                border: '1px solid var(--ds-border)',
                fontSize: '14px'
              }}
            />
          </div>

          {/* Optional Fields */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ fontSize: '14px', fontWeight: '500', display: 'block', marginBottom: '8px' }}>
              Plot Size (Optional)
            </label>
            <input
              type="text"
              value={formData.plotSize}
              onChange={(e) => setFormData({ ...formData, plotSize: e.target.value })}
              placeholder="e.g., 1500 sq ft"
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 'var(--ds-radius-small)',
                border: '1px solid var(--ds-border)',
                fontSize: '14px'
              }}
            />
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label style={{ fontSize: '14px', fontWeight: '500', display: 'block', marginBottom: '8px' }}>
              Plot Number (Optional)
            </label>
            <input
              type="text"
              value={formData.plotNumber}
              onChange={(e) => setFormData({ ...formData, plotNumber: e.target.value })}
              placeholder="e.g., A-15"
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 'var(--ds-radius-small)',
                border: '1px solid var(--ds-border)',
                fontSize: '14px'
              }}
            />
          </div>

          {/* Payment Information */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ fontSize: '14px', fontWeight: '500', display: 'block', marginBottom: '8px' }}>
              Booking Amount (Optional)
            </label>
            <input
              type="number"
              value={formData.bookingAmount}
              onChange={(e) => setFormData({ ...formData, bookingAmount: e.target.value })}
              min="0"
              step="1000"
              placeholder="Amount paid at booking"
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 'var(--ds-radius-small)',
                border: '1px solid var(--ds-border)',
                fontSize: '14px'
              }}
            />
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label style={{ fontSize: '14px', fontWeight: '500', display: 'block', marginBottom: '8px' }}>
              Registration Amount (Optional)
            </label>
            <input
              type="number"
              value={formData.registrationAmount}
              onChange={(e) => setFormData({ ...formData, registrationAmount: e.target.value })}
              min="0"
              step="1000"
              placeholder="Amount paid at registration"
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 'var(--ds-radius-small)',
                border: '1px solid var(--ds-border)',
                fontSize: '14px'
              }}
            />
          </div>

          {/* Dates */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
            <div>
              <label style={{ fontSize: '14px', fontWeight: '500', display: 'block', marginBottom: '8px' }}>
                Booking Date (Optional)
              </label>
              <input
                type="date"
                value={formData.bookingDate}
                onChange={(e) => setFormData({ ...formData, bookingDate: e.target.value })}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 'var(--ds-radius-small)',
                  border: '1px solid var(--ds-border)',
                  fontSize: '14px'
                }}
              />
            </div>
            <div>
              <label style={{ fontSize: '14px', fontWeight: '500', display: 'block', marginBottom: '8px' }}>
                Registration Date (Optional)
              </label>
              <input
                type="date"
                value={formData.registrationDate}
                onChange={(e) => setFormData({ ...formData, registrationDate: e.target.value })}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 'var(--ds-radius-small)',
                  border: '1px solid var(--ds-border)',
                  fontSize: '14px'
                }}
              />
            </div>
          </div>

          <div style={{ marginBottom: '16px' }}>
            <label style={{ fontSize: '14px', fontWeight: '500', display: 'block', marginBottom: '8px' }}>
              Expected Handover Date (Optional)
            </label>
            <input
              type="date"
              value={formData.expectedHandoverDate}
              onChange={(e) => setFormData({ ...formData, expectedHandoverDate: e.target.value })}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 'var(--ds-radius-small)',
                border: '1px solid var(--ds-border)',
                fontSize: '14px'
              }}
            />
          </div>

          {/* Commission */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ fontSize: '14px', fontWeight: '500', display: 'block', marginBottom: '8px' }}>
              Commission Percentage (Optional)
            </label>
            <input
              type="number"
              value={formData.commissionPercent}
              onChange={(e) => setFormData({ ...formData, commissionPercent: e.target.value })}
              min="0"
              max="100"
              step="0.1"
              placeholder="e.g., 2.5"
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 'var(--ds-radius-small)',
                border: '1px solid var(--ds-border)',
                fontSize: '14px'
              }}
            />
            <small style={{ fontSize: '12px', color: 'var(--ds-text-secondary)' }}>
              Leave blank to use agreement default rate
            </small>
          </div>

          {error && (
            <div style={{
              padding: '12px',
              backgroundColor: '#fef3c7',
              border: '1px solid #f59e0b',
              borderRadius: 'var(--ds-radius-small)',
              marginBottom: '16px',
              fontSize: '14px'
            }}>
              {error}
            </div>
          )}

          <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              style={{
                padding: '10px 20px',
                borderRadius: 'var(--ds-radius-small)',
                border: '1px solid var(--ds-border)',
                backgroundColor: 'var(--ds-white)',
                fontSize: '14px',
                cursor: loading ? 'not-allowed' : 'pointer'
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || (duplicateCheck && duplicateCheck.exists)}
              style={{
                padding: '10px 20px',
                borderRadius: 'var(--ds-radius-small)',
                border: '1px solid var(--ds-trust)',
                backgroundColor: 'var(--ds-trust)',
                color: 'var(--ds-white)',
                fontSize: '14px',
                cursor: loading || (duplicateCheck && duplicateCheck.exists) ? 'not-allowed' : 'pointer',
                opacity: loading || (duplicateCheck && duplicateCheck.exists) ? 0.5 : 1
              }}
            >
              {loading ? 'Creating Deal...' : 'Create Deal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
