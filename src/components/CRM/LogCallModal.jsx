import React, { useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { Calendar, Clock, MessageSquare, Phone, PhoneCall, X } from 'lucide-react';
import { functions } from '../../firebaseConfig';
import { normalizeIndianPhone } from '../../utils/crmLeadModel';
import { updateNoteWithDate } from '../../utils/noteDateShortcut';
import NoteText from './NoteText';

const CALL_OUTCOMES = [
  'Connected and discussed',
  'No answer',
  'Busy',
  'Call rejected',
  'Wrong number',
  'Interested',
  'Not interested',
  'Callback requested',
  'Meeting scheduled',
  'Loan assistance required',
  'Other'
];

export default function LogCallModal({
  isOpen,
  lead,
  currentUser,
  onClose,
  onCallLogged,
  onOpenPreview
}) {
  const [direction, setDirection] = useState('outgoing');
  const [outcome, setOutcome] = useState(CALL_OUTCOMES[0]);
  const [notes, setNotes] = useState('');
  const [hasFollowUp, setHasFollowUp] = useState(false);
  const [followUpDate, setFollowUpDate] = useState(
    new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  );
  const [followUpTime, setFollowUpTime] = useState('11:00');
  const [followUpReason, setFollowUpReason] = useState('Callback requested from Zinoo CRM');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !lead) return null;

  const phoneDisplay = lead.phone || lead.mobile || '';
  const normalizedPhone = normalizeIndianPhone(phoneDisplay);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving) return;

    if (hasFollowUp && (!followUpDate || !followUpTime)) {
      setError('Please provide both follow-up date and time.');
      return;
    }

    setSaving(true);
    setError('');

    try {
      let followUpAtMillis = null;
      if (hasFollowUp && followUpDate && followUpTime) {
        const combined = new Date(`${followUpDate}T${followUpTime}:00`);
        if (!Number.isNaN(combined.getTime())) {
          followUpAtMillis = combined.getTime();
        }
      }

      const idempotencyKey = `web_call_${crypto.randomUUID()}`;
      const recordFn = httpsCallable(functions, 'recordDialerCall');

      const payload = {
        phoneNumberNormalized: normalizedPhone || phoneDisplay,
        direction,
        startedAtMillis: Date.now(),
        endedAtMillis: null,
        durationSeconds: null,
        callStatus: 'unknown',
        outcome,
        notes: notes.trim(),
        leadId: lead.id,
        leadCollection: 'leads',
        idempotencyKey,
        source: 'telecom',
        ...(followUpAtMillis != null
          ? {
              followUpAtMillis,
              followUpDate,
              followUpTime,
              followUpReason: followUpReason.trim() || 'Callback requested from Zinoo CRM'
            }
          : {})
      };

      const response = await recordFn(payload);
      const activityId = response.data?.id;

      // Optimistically inform parent to update local state immediately
      const createdNote = notes.trim()
        ? {
            id: `note_${activityId}`,
            callActivityId: activityId,
            source: 'dialer',
            callOutcome: outcome,
            text: notes.trim(),
            createdAt: new Date().toISOString(),
            createdByName: currentUser?.displayName || currentUser?.name || 'Admin'
          }
        : null;

      const followUpUpdate = hasFollowUp && followUpDate && followUpTime
        ? {
            id: `${activityId}_followup`,
            date: followUpDate,
            time: followUpTime,
            reason: followUpReason.trim(),
            status: 'Pending',
            createdAt: new Date().toISOString()
          }
        : null;

      onCallLogged?.({
        leadId: lead.id,
        note: createdNote,
        followUp: followUpUpdate,
        nextFollowUpAt: hasFollowUp ? `${followUpDate}T${followUpTime}:00` : undefined,
        nextFollowUpReason: hasFollowUp ? followUpReason.trim() : undefined
      });

      onClose();
    } catch (err) {
      console.error('[Zinoo CRM] Error logging call activity:', err);
      setError(err?.message || 'Could not save call log. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="crm-modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="crm-modal" role="dialog" aria-modal="true" aria-labelledby="log-call-title">
        <div className="crm-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ background: '#eff6ff', padding: 8, borderRadius: 8 }}>
              <PhoneCall size={20} color="#2563eb" />
            </div>
            <div>
              <h3 id="log-call-title" style={{ margin: 0, fontSize: 16 }}>
                Log Call — {lead.name || phoneDisplay || 'Lead'}
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748b' }}>
                Manual call log · Status and duration are not tracked automatically on web.
              </p>
            </div>
          </div>
          <button type="button" className="crm-icon-btn" onClick={onClose} aria-label="Close call logger">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="crm-modal-body" style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Quick dial device action */}
            {phoneDisplay && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 14px',
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8
                }}
              >
                <div>
                  <span style={{ fontSize: 11, color: '#64748b', display: 'block' }}>Customer Number</span>
                  <strong style={{ fontSize: 14, color: '#0f172a' }}>{phoneDisplay}</strong>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {onOpenPreview ? (
                    <button
                      type="button"
                      className="crm-btn crm-btn-primary"
                      style={{ height: 32, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      onClick={onOpenPreview}
                    >
                      <Phone size={13} /> Open Zinoo Dialer
                    </button>
                  ) : null}
                </div>
              </div>
            )}

            {/* Existing CRM Notes Preview */}
            {Array.isArray(lead?.notes) && lead.notes.length > 0 && (
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px 12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#1e293b', marginBottom: 8 }}>
                  <MessageSquare size={13} color="#2563eb" />
                  <span>Previous notes ({lead.notes.length})</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 110, overflowY: 'auto' }}>
                  {lead.notes.slice(-5).reverse().map((item, idx) => (
                    <div key={item.id || idx} style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 6, padding: '6px 8px', fontSize: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#64748b', marginBottom: 2 }}>
                        <strong style={{ color: '#334155' }}>{item.createdByName || 'Agent'}</strong>
                        <span>{item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : ''}</span>
                        {(item.source === 'dialer' || item.callActivityId) && (
                          <span style={{ fontSize: 10, background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: 4, padding: '1px 5px' }}>
                            Call note{item.callOutcome ? ` · ${item.callOutcome}` : ''}
                          </span>
                        )}
                      </div>
                      <div style={{ color: '#1e293b', wordBreak: 'break-word' }}>
                        <NoteText text={item.text} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Direction & Outcome */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
                Direction
                <select
                  value={direction}
                  onChange={(e) => setDirection(e.target.value)}
                  style={{ height: 36, padding: '0 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                >
                  <option value="outgoing">Outgoing Call</option>
                  <option value="incoming">Incoming Call</option>
                </select>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
                Call Outcome
                <select
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  style={{ height: 36, padding: '0 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                >
                  {CALL_OUTCOMES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Notes */}
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600 }}>
              Call Notes
              <textarea
                value={notes}
                onChange={(e) => updateNoteWithDate(e, setNotes)}
                placeholder="Summarize the discussion, feedback, or next steps..."
                rows={3}
                style={{
                  width: '100%',
                  padding: 10,
                  borderRadius: 8,
                  border: '1px solid #cbd5e1',
                  fontSize: 13,
                  resize: 'vertical'
                }}
              />
              <small style={{ color: '#64748b', fontSize: 11, fontWeight: 'normal' }}>
                /, . or @ inserts today’s date · Saved notes appear in CRM Notes and Activity History.
              </small>
            </label>

            {/* Follow-up Section */}
            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 12 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={hasFollowUp}
                  onChange={(e) => setHasFollowUp(e.target.checked)}
                />
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Calendar size={14} color="#2563eb" /> Schedule a follow-up after this call
                </span>
              </label>

              {hasFollowUp && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 10, padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                    Date
                    <input
                      type="date"
                      value={followUpDate}
                      onChange={(e) => setFollowUpDate(e.target.value)}
                      min={new Date().toISOString().slice(0, 10)}
                      style={{ height: 34, padding: '0 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                    Time
                    <input
                      type="time"
                      value={followUpTime}
                      onChange={(e) => setFollowUpTime(e.target.value)}
                      style={{ height: 34, padding: '0 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                    />
                  </label>
                  <label style={{ gridColumn: 'span 2', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                    Reason
                    <input
                      type="text"
                      value={followUpReason}
                      onChange={(e) => setFollowUpReason(e.target.value)}
                      placeholder="e.g. Discuss site visit availability"
                      style={{ height: 34, padding: '0 8px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
                    />
                  </label>
                </div>
              )}
            </div>

            {error && <div style={{ color: '#dc2626', fontSize: 12, fontWeight: 600 }}>{error}</div>}
          </div>

          <div
            style={{
              padding: '12px 20px',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 8,
              background: '#f8fafc'
            }}
          >
            <button
              type="button"
              className="crm-btn crm-btn-secondary"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="crm-btn crm-btn-primary"
              disabled={saving}
            >
              {saving ? 'Saving call log…' : 'Save Call & Notes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

