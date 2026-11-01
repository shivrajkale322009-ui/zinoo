import React, { useEffect, useMemo, useRef, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import {
  Calendar,
  Clock3,
  History,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Search,
  Settings,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { functions } from '../../firebaseConfig';
import { normalizeIndianPhone } from '../../utils/crmLeadModel';
import { updateNoteWithDate } from '../../utils/noteDateShortcut';
import NoteText from '../CRM/NoteText';
import './zinoo-dialer-preview.css';

const TABS = [
  { id: 'keypad', label: 'Keypad', icon: Phone },
  { id: 'recent', label: 'Recent', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings }
];
const KEYS = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['*', '0', '#']];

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

function formatCallDate(value) {
  const date = value?.toDate ? value.toDate() : value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(date)
    : 'Time unavailable';
}

function formatTimer(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function ZinooDialerPreview({
  leads = [],
  callActivities = [],
  initialNumber = '',
  initialLead = null,
  currentUser = null,
  onCallLogged = null,
  onClose
}) {
  const [tab, setTab] = useState('keypad');
  const [number, setNumber] = useState(initialNumber);
  const [crmQuery, setCrmQuery] = useState('');
  const [showMatches, setShowMatches] = useState(false);
  const [selectedLead, setSelectedLead] = useState(initialLead?.name || initialLead?.fullName || '');
  const [selectedLeadRecord, setSelectedLeadRecord] = useState(initialLead || null);
  const [notice, setNotice] = useState('');

  // Call session states
  const [callScreen, setCallScreen] = useState(() => (initialLead || initialNumber ? 'active' : 'idle')); // 'idle' | 'active' | 'wrapup'
  const [callDuration, setCallDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeaker, setIsSpeaker] = useState(false);
  const timerRef = useRef(null);

  // Post-call wrap-up states
  const [outcome, setOutcome] = useState(CALL_OUTCOMES[0]);
  const [wrapUpNotes, setWrapUpNotes] = useState('');
  const [hasFollowUp, setHasFollowUp] = useState(false);
  const [followUpDate, setFollowUpDate] = useState(new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  const [followUpTime, setFollowUpTime] = useState('11:00');
  const [followUpReason, setFollowUpReason] = useState('Callback requested from Zinoo Dialer');
  const [savingWrapUp, setSavingWrapUp] = useState(false);
  const [wrapUpError, setWrapUpError] = useState('');

  useEffect(() => {
    if (callScreen === 'active') {
      if (!timerRef.current) {
        timerRef.current = setInterval(() => {
          setCallDuration((prev) => prev + 1);
        }, 1000);
      }
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  }, [callScreen]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const onKeyDown = (event) => event.key === 'Escape' && callScreen !== 'active' && onClose();
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [callScreen, onClose]);

  const leadRecord = useMemo(() => {
    if (selectedLeadRecord) return selectedLeadRecord;
    if (initialLead) return initialLead;
    const targetLeadId = initialLead?.id || selectedLeadRecord?.id;
    if (targetLeadId) {
      const found = leads.find((l) => l.id === targetLeadId);
      if (found) return found;
    }
    const normalized = normalizeIndianPhone(number) || number.trim();
    if (normalized) {
      const found = leads.find((l) => {
        const lp = normalizeIndianPhone(l.phone || l.mobile || '');
        return lp && lp === normalized;
      });
      if (found) return found;
    }
    return null;
  }, [selectedLeadRecord, initialLead, leads, number]);

  const existingNotes = useMemo(() => {
    const raw = leadRecord?.notes;
    if (!Array.isArray(raw)) return [];
    return [...raw].sort((a, b) => {
      const timeA = new Date(a?.createdAt || 0).getTime();
      const timeB = new Date(b?.createdAt || 0).getTime();
      return timeB - timeA;
    });
  }, [leadRecord]);

  const matches = useMemo(() => {
    const term = crmQuery.trim().toLowerCase();
    if (!term) return [];
    return leads.filter((lead) =>
      [lead.name, lead.fullName, lead.phone, lead.mobile, lead.id, lead.propertyLocality, lead.propertyCity]
        .some((value) => String(value || '').toLowerCase().includes(term))
    ).slice(0, 4);
  }, [crmQuery, leads]);

  const chooseLead = (lead) => {
    setSelectedLead(lead.name || lead.fullName || 'Selected lead');
    setSelectedLeadRecord(lead);
    const phoneVal = lead.phone || lead.mobile || '';
    if (phoneVal) setNumber(String(phoneVal));
    setShowMatches(false);
    setNotice('');
  };

  const startCall = () => {
    const targetNumber = number.trim();
    if (!targetNumber) {
      setNotice('Enter a phone number first.');
      return;
    }
    setNotice('');
    setCallDuration(0);
    setIsMuted(false);
    setIsSpeaker(false);
    setCallScreen('active');

    timerRef.current = setInterval(() => {
      setCallDuration((prev) => prev + 1);
    }, 1000);
  };

  const endCall = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setCallScreen('wrapup');
  };

  const handleSaveWrapUp = async () => {
    if (savingWrapUp) return;
    setSavingWrapUp(true);
    setWrapUpError('');

    try {
      const targetLeadId = selectedLeadRecord?.id || initialLead?.id || '';
      const normalized = normalizeIndianPhone(number) || number.trim();
      const idempotencyKey = `web_dialer_${crypto.randomUUID()}`;

      let followUpAtMillis = null;
      if (hasFollowUp && followUpDate && followUpTime) {
        const combined = new Date(`${followUpDate}T${followUpTime}:00`);
        if (!Number.isNaN(combined.getTime())) {
          followUpAtMillis = combined.getTime();
        }
      }

      const payload = {
        phoneNumberNormalized: normalized,
        direction: 'outgoing',
        startedAtMillis: Date.now() - (callDuration * 1000),
        endedAtMillis: Date.now(),
        durationSeconds: callDuration,
        callStatus: 'connected',
        outcome,
        notes: wrapUpNotes.trim(),
        leadId: targetLeadId || null,
        leadCollection: targetLeadId ? 'leads' : null,
        idempotencyKey,
        source: 'telecom',
        ...(followUpAtMillis != null
          ? {
              followUpAtMillis,
              followUpDate,
              followUpTime,
              followUpReason: followUpReason.trim() || 'Callback requested from Zinoo Dialer'
            }
          : {})
      };

      const recordFn = httpsCallable(functions, 'recordDialerCall');
      const response = await recordFn(payload);
      const activityId = response.data?.id;

      if (targetLeadId) {
        const createdNote = wrapUpNotes.trim()
          ? {
              id: `note_${activityId}`,
              callActivityId: activityId,
              source: 'dialer',
              callOutcome: outcome,
              text: wrapUpNotes.trim(),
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
          leadId: targetLeadId,
          note: createdNote,
          followUp: followUpUpdate,
          nextFollowUpAt: hasFollowUp ? `${followUpDate}T${followUpTime}:00` : undefined,
          nextFollowUpReason: hasFollowUp ? followUpReason.trim() : undefined
        });
      }

      onClose();
    } catch (err) {
      console.error('[Zinoo Dialer] Error saving call wrap-up:', err);
      setWrapUpError(err?.message || 'Failed to save call details.');
    } finally {
      setSavingWrapUp(false);
    }
  };

  const handleSkipWrapUp = () => {
    setCallScreen('idle');
    setCallDuration(0);
    setWrapUpNotes('');
    if (initialLead) onClose();
  };

  return (
    <div
      className="zinoo-dialer-preview-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && callScreen !== 'active' && onClose()}
    >
      <section
        className="zinoo-dialer-preview-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="zinoo-preview-title"
      >
        <header className="zinoo-dialer-preview-heading">
          <div>
            <h2 id="zinoo-preview-title">Zinoo Built-in Dialer</h2>
            <p>Direct CRM calling and post-call notes wrap-up.</p>
          </div>
          {callScreen !== 'active' && (
            <button
              type="button"
              className="zinoo-dialer-preview-close"
              onClick={onClose}
              aria-label="Close Zinoo Dialer"
            >
              <X size={19} />
            </button>
          )}
        </header>

        <div className="zinoo-dialer-phone-frame">
          <div className="zinoo-dialer-phone-screen">
            <div className="zinoo-dialer-status-bar">
              <span>9:41</span>
              <span aria-hidden="true">● ● ● ▰</span>
            </div>

            <div className="zinoo-dialer-app-heading">
              <h3>Zinoo Dialer</h3>
              <span className="zinoo-dialer-brand-mark">
                <Phone size={19} />
              </span>
            </div>

            <div className="zinoo-dialer-preview-content">
              {/* SCREEN 1: ACTIVE IN-CALL */}
              {callScreen === 'active' && (
                <div className="zinoo-dialer-incall-view">
                  <div>
                    <div className="zinoo-dialer-incall-avatar">
                      <Phone size={28} />
                    </div>
                    <h4 className="zinoo-dialer-incall-name">{selectedLead || 'Ongoing Call'}</h4>
                    <p className="zinoo-dialer-incall-number">{number}</p>
                    <div className="zinoo-dialer-incall-timer">{formatTimer(callDuration)}</div>
                  </div>

                  <div className="zinoo-dialer-incall-actions">
                    <button
                      type="button"
                      className={`zinoo-dialer-incall-tool-btn ${isMuted ? 'active' : ''}`}
                      onClick={() => setIsMuted(!isMuted)}
                      aria-label={isMuted ? 'Unmute' : 'Mute'}
                    >
                      {isMuted ? <MicOff size={20} /> : <Mic size={20} />}
                    </button>
                    <button
                      type="button"
                      className={`zinoo-dialer-incall-tool-btn ${isSpeaker ? 'active' : ''}`}
                      onClick={() => setIsSpeaker(!isSpeaker)}
                      aria-label={isSpeaker ? 'Speaker off' : 'Speaker on'}
                    >
                      {isSpeaker ? <Volume2 size={20} /> : <VolumeX size={20} />}
                    </button>
                  </div>

                  <button
                    type="button"
                    className="zinoo-dialer-endcall-button"
                    onClick={endCall}
                    aria-label="End Call"
                  >
                    <PhoneOff size={26} />
                  </button>
                </div>
              )}

              {/* SCREEN 2: POST-CALL WRAP-UP */}
              {callScreen === 'wrapup' && (
                <div className="zinoo-dialer-wrapup-view">
                  <h4 className="zinoo-dialer-wrapup-heading">Call wrap-up</h4>
                  <p className="zinoo-dialer-wrapup-sub">
                    {selectedLead ? `${selectedLead} · ` : ''}
                    {callDuration > 0 ? `${callDuration}s call` : 'Call ended'}
                  </p>

                  <label className="zinoo-dialer-wrapup-field">
                    Call outcome
                    <select value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                      {CALL_OUTCOMES.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </label>

                  {existingNotes.length > 0 && (
                    <div className="zinoo-dialer-existing-notes-section">
                      <div className="zinoo-dialer-existing-notes-header">
                        <MessageSquare size={13} color="#2563eb" />
                        <span>Previous notes ({existingNotes.length})</span>
                      </div>
                      <div className="zinoo-dialer-existing-notes-list">
                        {existingNotes.map((item, idx) => (
                          <div key={item.id || idx} className="zinoo-dialer-existing-note-card">
                            <div className="zinoo-dialer-existing-note-meta">
                              <span className="zinoo-dialer-existing-note-author">
                                {item.createdByName || 'Agent'}
                              </span>
                              {item.createdAt && (
                                <span className="zinoo-dialer-existing-note-date">
                                  {formatCallDate(item.createdAt)}
                                </span>
                              )}
                              {(item.source === 'dialer' || item.callActivityId) && (
                                <span className="zinoo-dialer-call-badge">
                                  <Phone size={9} /> Call note{item.callOutcome ? ` · ${item.callOutcome}` : ''}
                                </span>
                              )}
                            </div>
                            <div className="zinoo-dialer-existing-note-text">
                              <NoteText text={item.text} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <label className="zinoo-dialer-wrapup-field">
                    Notes
                    <textarea
                      value={wrapUpNotes}
                      onChange={(e) => updateNoteWithDate(e, setWrapUpNotes)}
                      placeholder="Type call wrap-up notes..."
                      rows={3}
                    />
                    <small style={{ color: '#64748b', fontSize: 10, fontWeight: 'normal' }}>
                      /, . or @ inserts today’s date · Saved to CRM Notes
                    </small>
                  </label>

                  <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 8 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, cursor: 'pointer', fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={hasFollowUp}
                        onChange={(e) => setHasFollowUp(e.target.checked)}
                      />
                      <span>Schedule a follow-up</span>
                    </label>

                    {hasFollowUp && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 6 }}>
                        <input
                          type="date"
                          value={followUpDate}
                          onChange={(e) => setFollowUpDate(e.target.value)}
                          min={new Date().toISOString().slice(0, 10)}
                        />
                        <input
                          type="time"
                          value={followUpTime}
                          onChange={(e) => setFollowUpTime(e.target.value)}
                        />
                        <input
                          type="text"
                          value={followUpReason}
                          onChange={(e) => setFollowUpReason(e.target.value)}
                          placeholder="Follow-up reason"
                          style={{ gridColumn: 'span 2' }}
                        />
                      </div>
                    )}
                  </div>

                  {wrapUpError && (
                    <small style={{ color: '#dc2626', fontSize: 10, fontWeight: 600 }}>
                      {wrapUpError}
                    </small>
                  )}

                  <button
                    type="button"
                    className="zinoo-dialer-wrapup-submit"
                    disabled={savingWrapUp}
                    onClick={handleSaveWrapUp}
                  >
                    {savingWrapUp ? 'Saving wrap-up…' : 'Save call activity'}
                  </button>

                  <button
                    type="button"
                    className="zinoo-dialer-wrapup-skip"
                    disabled={savingWrapUp}
                    onClick={handleSkipWrapUp}
                  >
                    Close without wrap-up
                  </button>
                </div>
              )}

              {/* SCREEN 3: KEYPAD (IDLE) */}
              {callScreen === 'idle' && tab === 'keypad' && (
                <div className="zinoo-dialer-keypad-view">
                  <label className="zinoo-dialer-number-field">
                    <div>
                      <input
                        aria-label="Phone number"
                        value={number}
                        onChange={(event) => {
                          setNumber(event.target.value);
                          setSelectedLead('');
                          setSelectedLeadRecord(null);
                          setNotice('');
                        }}
                        placeholder="Enter number"
                        inputMode="tel"
                      />
                      <button
                        type="button"
                        onClick={() => setNumber((value) => value.slice(0, -1))}
                        aria-label="Delete last digit"
                      >
                        ⌫
                      </button>
                    </div>
                  </label>

                  <label className="zinoo-dialer-search-field">
                    <div>
                      <Search size={16} />
                      <input
                        aria-label="Search CRM by name or lead ID"
                        value={crmQuery}
                        onChange={(event) => {
                          setCrmQuery(event.target.value);
                          setShowMatches(false);
                        }}
                        onKeyDown={(event) => event.key === 'Enter' && setShowMatches(true)}
                        placeholder="Search leads"
                      />
                      <button
                        type="button"
                        onClick={() => setShowMatches(true)}
                        aria-label="Search Zinoo CRM"
                      >
                        <Search size={16} />
                      </button>
                    </div>
                  </label>

                  {showMatches && (
                    <div className="zinoo-dialer-matches" role="list" aria-label="CRM search results">
                      {matches.length ? (
                        matches.map((lead) => (
                          <button key={lead.id} type="button" role="listitem" onClick={() => chooseLead(lead)}>
                            <strong>{lead.name || lead.fullName || 'Unnamed lead'}</strong>
                            <small>{lead.phone || lead.mobile || 'No phone number'}</small>
                          </button>
                        ))
                      ) : (
                        <p>No matching lead found.</p>
                      )}
                    </div>
                  )}

                  {selectedLead && (
                    <p className="zinoo-dialer-selected-lead">Selected for call: {selectedLead}</p>
                  )}

                  <div className="zinoo-dialer-keys" aria-label="Number keypad">
                    {KEYS.flat().map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setNumber((value) => value + key);
                          setNotice('');
                        }}
                        aria-label={`Add ${key}`}
                      >
                        {key}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    className="zinoo-dialer-call-button"
                    onClick={startCall}
                    aria-label="Start Call"
                    style={{ marginTop: 14 }}
                  >
                    <Phone size={23} fill="currentColor" />
                  </button>
                  {notice && <p className="zinoo-dialer-preview-notice" role="status">{notice}</p>}
                </div>
              )}

              {/* SCREEN 4: RECENT CALLS */}
              {callScreen === 'idle' && tab === 'recent' && (
                <div className="zinoo-dialer-recent-view">
                  <h4>Recent calls</h4>
                  <p className="zinoo-dialer-muted">Calls linked to your Zinoo CRM account</p>
                  {callActivities.length ? (
                    callActivities.slice(0, 8).map((call) => (
                      <article className="zinoo-dialer-call-row" key={call.id}>
                        <span className="zinoo-dialer-call-icon">
                          <Phone size={17} />
                        </span>
                        <div>
                          <strong>{call.leadName || call.phoneNumberNormalized || 'Unknown contact'}</strong>
                          <small>
                            {call.direction || 'Call'} · {formatCallDate(call.startedAt)}
                          </small>
                        </div>
                        <span className="zinoo-dialer-call-status">
                          {call.outcome || call.callStatus || 'Logged'}
                        </span>
                      </article>
                    ))
                  ) : (
                    <div className="zinoo-dialer-empty-recent">
                      <Clock3 size={25} />
                      <strong>No recent calls yet</strong>
                      <span>Calls handled by Zinoo will appear here.</span>
                    </div>
                  )}
                </div>
              )}

              {/* SCREEN 5: SETTINGS */}
              {callScreen === 'idle' && tab === 'settings' && (
                <div className="zinoo-dialer-settings-view">
                  <span className="zinoo-dialer-settings-icon">
                    <Settings size={22} />
                  </span>
                  <h4>Default phone app</h4>
                  <p>
                    Choose Zinoo as your phone app on Android to use hardware controls and link all calls directly to CRM leads.
                  </p>
                  <div className="zinoo-dialer-settings-status">
                    <span style={{ background: '#12b76a' }} /> Zinoo Web Dialer Ready
                  </div>
                  <button type="button" disabled style={{ background: '#eaf2ff', color: '#155eef' }}>
                    Active Built-in Calling Mode
                  </button>
                  <small>Web calls execute inside Zinoo with automatic post-call note sync.</small>
                </div>
              )}
            </div>

            {callScreen === 'idle' && (
              <nav className="zinoo-dialer-tabs" aria-label="Dialer preview sections" role="tablist">
                {TABS.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-label={label}
                    aria-selected={tab === id}
                    className={tab === id ? 'active' : ''}
                    onClick={() => {
                      setTab(id);
                      setNotice('');
                    }}
                  >
                    <Icon size={21} />
                  </button>
                ))}
              </nav>
            )}

            <div className="zinoo-dialer-system-bar">
              <span />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
