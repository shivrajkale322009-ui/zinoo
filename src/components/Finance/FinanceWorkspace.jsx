import React, { useEffect, useMemo, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  Activity, ArrowDownUp, BadgeIndianRupee, Building2, CalendarClock, Check, ChevronDown,
  CircleAlert, Clock3, FileText, HandCoins, LayoutDashboard, Phone, Plus, Search, ShieldCheck,
  UserRound, Users, WalletCards
} from 'lucide-react';
import { auth } from '../../firebaseConfig';
import {
  canReferFinanceLead, canTransitionFinanceLead, COMMISSION_STATUSES,
  deriveFinanceMetrics, estimateCommission, FINANCE_CONSENT_NOTICE_VERSION,
  FINANCE_CONSENT_PURPOSE, FINANCE_LEAD_STATUSES, LOAN_CATEGORIES,
  getFollowUpBucket
} from '../../utils/financeCrm';
import {
  completeFinanceFollowUp, createCommissionRecord, grantFinanceConsent, revokeFinanceConsent,
  subscribeFinanceWorkspace, updateCommissionRecord, updateFinanceApplication,
  updateFinanceLead
} from '../../services/financeCrmService';
import {
  FinanceApplicationForm, FinanceField, FinanceFollowUpForm, FinanceLeadForm,
  FinanceModal, FinancePartnerForm, FinanceTermsForm
} from './FinanceForms';
import ZinooDialerPreview from './ZinooDialerPreview';
import { syncNativeAuthSession } from '../../services/authSessionService';
import './finance-crm.css';

const NativeDialer = registerPlugin('ZinooDialer');

const NAV = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'leads', label: 'Leads', icon: Users },
  { id: 'dialer', label: 'Dialer', icon: Phone },
  { id: 'followups', label: 'Follow-ups', icon: CalendarClock },
  { id: 'applications', label: 'Loan Applications', icon: FileText },
  { id: 'partners', label: 'Partners', icon: Building2 },
  { id: 'settings', label: 'Settings', icon: Activity }
];
const PAGE_SIZE = 10;
const formatMoney = (amount, compact = false) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0,
  notation: compact ? 'compact' : 'standard'
}).format(Number(amount) || 0);
const dateOf = (value) => value?.toDate ? value.toDate() : value ? new Date(value) : null;
const formatDate = (value, options = { day: 'numeric', month: 'short', year: 'numeric' }) => {
  const date = dateOf(value);
  return date && Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('en-IN', options).format(date) : '—';
};
const toLocalDateInput = (value) => {
  const date = value?.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};
const formatDateTime = (value) => formatDate(value, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function EmptyState({ icon: Icon = Users, title, body, action, onAction }) {
  return <div className="finance-empty-state"><span className="finance-empty-icon"><Icon size={23} /></span><h3>{title}</h3><p>{body}</p>{action && <button type="button" className="finance-button" onClick={onAction}><Plus size={16} />{action}</button>}</div>;
}

function MetricCard({ label, value, icon: Icon, tone = '' , note = '' }) {
  return <article className={`finance-metric-card ${tone}`}><div className="finance-metric-top"><span>{label}</span><Icon size={18} /></div><strong>{value}</strong>{note && <small>{note}</small>}</article>;
}

function StatusBadge({ value }) {
  const key = String(value || 'New').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return <span className={`finance-status-badge status-${key}`}>{value || 'New'}</span>;
}

function SectionHeader({ eyebrow, title, description, actionLabel, onAction }) {
  return <div className="finance-section-header"><div><p className="finance-eyebrow">{eyebrow}</p><h1>{title}</h1>{description && <p className="finance-page-description">{description}</p>}</div>{actionLabel && <button type="button" className="finance-button" onClick={onAction}><Plus size={17} />{actionLabel}</button>}</div>;
}

function LeadTable({ leads, onOpen, compact = false }) {
  if (!leads.length) return <EmptyState title="No finance leads yet" body="Add a lead when a customer asks for financing support and agrees to the relevant use of their details." action={compact ? undefined : 'Add lead'} onAction={undefined} />;
  return <div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>Customer</th><th>Property</th><th>Loan request</th><th>Source</th><th>Status</th><th>Next follow-up</th><th>Updated</th></tr></thead><tbody>{leads.map((lead) => <tr key={lead.id} onClick={() => onOpen(lead)} tabIndex="0" onKeyDown={(event) => event.key === 'Enter' && onOpen(lead)}><td><button className="finance-name-link" type="button" onClick={(event) => { event.stopPropagation(); onOpen(lead); }}>{lead.fullName}</button><small>{lead.mobile}</small></td><td>{lead.propertyCategory}<small>{[lead.propertyLocality, lead.propertyCity].filter(Boolean).join(', ')}</small></td><td>{lead.loanCategory}<small>{formatMoney(lead.desiredLoanAmount, true)}</small></td><td>{lead.leadSource}</td><td><StatusBadge value={lead.status} /></td><td>{formatDateTime(lead.nextFollowUpAt)}</td><td>{formatDate(lead.updatedAt)}</td></tr>)}</tbody></table></div>;
}

function ApplicationTable({ applications, onUpdate, onCreateCommission, leads, terms, records }) {
  if (!applications.length) return <EmptyState icon={FileText} title="No applications recorded" body="Once a customer has given specific partner referral consent, record each manual partner referral here." />;
  return <div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>Application</th><th>Customer</th><th>Partner / lender</th><th>Requested</th><th>Status source</th><th>Updated</th><th>Commission</th><th></th></tr></thead><tbody>{applications.map((application) => {
    const lead = leads.find((item) => item.id === application.leadId);
    const existingRecord = records.find((record) => record.applicationId === application.id);
    const estimate = estimateCommission(application, terms);
    return <tr key={application.id}><td><strong>APP-{application.id.slice(0, 7).toUpperCase()}</strong><small>{formatDate(application.referralDate)}</small></td><td>{lead?.fullName || 'Lead unavailable'}<small>{lead?.mobile}</small></td><td>{application.partnerName}<small>{application.lenderName || 'Lender not specified'}</small></td><td>{formatMoney(application.requestedAmount, true)}</td><td><StatusBadge value={application.status} /><small>{application.statusSource}</small></td><td>{formatDate(application.updatedAt)}</td><td>{existingRecord ? <StatusBadge value={existingRecord.paymentStatus} /> : estimate != null ? <span className="finance-estimate">~{formatMoney(estimate, true)}</span> : <span className="finance-muted">Unconfigured</span>}</td><td className="finance-row-actions"><button type="button" className="finance-button small secondary" onClick={() => onUpdate(application)}>Update</button>{application.status === 'Disbursed' && application.disbursalConfirmed && !existingRecord && <button type="button" className="finance-button small" onClick={() => onCreateCommission(application)}>Ledger</button>}</td></tr>;
  })}</tbody></table></div>;
}

function FollowUpDialog({ followUp, onClose, onSave }) {
  const [outcome, setOutcome] = useState(''); const [nextDate, setNextDate] = useState(''); const [error, setError] = useState(''); const [saving, setSaving] = useState(false);
  const submit = async (event) => { event.preventDefault(); if (!outcome.trim()) { setError('Add a short outcome before completing this follow-up.'); return; } setSaving(true); try { await onSave(outcome, nextDate); } catch (e) { setError(e?.message || 'This follow-up could not be completed.'); setSaving(false); } };
  return <FinanceModal title="Complete follow-up" onClose={onClose}><form className="finance-form" onSubmit={submit}><FinanceField label="Outcome" required><textarea rows="3" maxLength="500" value={outcome} onChange={(e) => setOutcome(e.target.value)} required /></FinanceField><FinanceField label="Next follow-up date" hint="Optional"><input type="datetime-local" value={nextDate} onChange={(e) => setNextDate(e.target.value)} /></FinanceField>{error && <div className="finance-error-banner">{error}</div>}<footer className="finance-form-actions"><button type="button" className="finance-button secondary" onClick={onClose}>Cancel</button><button className="finance-button" disabled={saving}>{saving ? 'Saving…' : 'Mark complete'}</button></footer></form></FinanceModal>;
}

function ApplicationStatusDialog({ application, onClose, onSave }) {
  const [status, setStatus] = useState(application.status || 'Referred');
  const [source, setSource] = useState(application.statusSource || 'Internal');
  const [reportedAt, setReportedAt] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState(application.disbursalAmount || '');
  const [confirmed, setConfirmed] = useState(Boolean(application.disbursalConfirmed));
  const [reference, setReference] = useState(application.partnerReference || '');
  const [note, setNote] = useState(''); const [error, setError] = useState(''); const [saving, setSaving] = useState(false);
  const submit = async (event) => { event.preventDefault(); setError('');
    if (['Approved', 'Disbursed'].includes(status) && !['Partner reported', 'Partner confirmed'].includes(source)) { setError('Record the status as partner-reported or partner-confirmed.'); return; }
    if (status === 'Disbursed' && (source !== 'Partner confirmed' || !confirmed || !(Number(amount) > 0))) { setError('Disbursal needs partner confirmation, a confirmed amount, and the confirmation checkbox.'); return; }
    setSaving(true);
    const reportedDate = new Date(`${reportedAt}T12:00:00`);
    const updates = { status, statusSource: source, statusReportedAt: reportedDate,
      lastVerifiedAt: source === 'Partner confirmed' ? reportedDate : null,
      partnerReference: reference.trim(), statusNote: note.trim() };
    if (status === 'Disbursed') Object.assign(updates, { disbursalAmount: Number(amount), disbursalConfirmed: confirmed, disbursalConfirmedAt: reportedDate });
    else Object.assign(updates, { disbursalAmount: 0, disbursalConfirmed: false, disbursalConfirmedAt: null });
    try { await onSave(updates); } catch (e) { setError(e?.message || 'Could not update this application.'); setSaving(false); }
  };
  return <FinanceModal title="Update partner status" onClose={onClose}><form className="finance-form" onSubmit={submit}>
    <div className="finance-warning-box"><strong>Manual partner status record</strong><p>Status is entered by you. This is not live partner data and Zinoo does not verify or submit this application.</p></div>
    <FinanceField label="Application status" required><select value={status} onChange={(e) => setStatus(e.target.value)}>{['Referred', 'Application Submitted', 'Under Review', 'Approved', 'Disbursed', 'Rejected', 'On Hold'].map((item) => <option key={item}>{item}</option>)}</select></FinanceField>
    <FinanceField label="Status source" required><select value={source} onChange={(e) => setSource(e.target.value)}>{['Internal', 'Customer reported', 'Partner reported', 'Partner confirmed'].map((item) => <option key={item}>{item}</option>)}</select></FinanceField>
    <FinanceField label={source === 'Partner confirmed' ? 'Date you confirmed with the partner' : 'Date reported'} required><input type="date" value={reportedAt} onChange={(e) => setReportedAt(e.target.value)} required /></FinanceField>
    <FinanceField label="Partner reference" hint="Optional"><input maxLength="120" value={reference} onChange={(e) => setReference(e.target.value)} /></FinanceField>
    {status === 'Disbursed' && <><FinanceField label="Partner-confirmed disbursal amount (₹)" required><input type="number" min="1" step="1000" value={amount} onChange={(e) => setAmount(e.target.value)} required /></FinanceField><label className="finance-checkbox finance-confirmation"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>I confirmed the disbursal using the partner’s approved process. This confirmation is recorded manually, not through a Zinoo integration.</span></label></>}
    <FinanceField label="Status note" hint="Optional; do not include document or credential details"><textarea rows="3" maxLength="500" value={note} onChange={(e) => setNote(e.target.value)} /></FinanceField>
    {error && <div className="finance-error-banner" role="alert">{error}</div>}<footer className="finance-form-actions"><button type="button" className="finance-button secondary" onClick={onClose}>Cancel</button><button className="finance-button" disabled={saving}>{saving ? 'Saving…' : 'Save status'}</button></footer>
  </form></FinanceModal>;
}

function ConsentDialog({ onClose, onSave }) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10)); const [confirmed, setConfirmed] = useState(false); const [error, setError] = useState(''); const [saving, setSaving] = useState(false);
  const submit = async (event) => { event.preventDefault(); if (!confirmed) { setError('Confirm that the customer agreed to this purpose.'); return; } setSaving(true); try { await onSave(new Date(`${date}T12:00:00`)); } catch (e) { setError(e?.message || 'Consent could not be saved.'); setSaving(false); } };
  return <FinanceModal title="Record partner referral consent" onClose={onClose}><form className="finance-form" onSubmit={submit}><div className="finance-consent-box"><strong>Specific consent notice</strong><p>{FINANCE_CONSENT_PURPOSE} This is separate from consent to use Zinoo. Consent is not an assurance of eligibility, approval, or disbursal.</p><p className="finance-notice-version">Notice version: {FINANCE_CONSENT_NOTICE_VERSION}</p></div><FinanceField label="Date consent was obtained" required><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></FinanceField><label className="finance-checkbox"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>I confirm the customer agreed after receiving the notice above.</span></label>{error && <div className="finance-error-banner">{error}</div>}<footer className="finance-form-actions"><button type="button" className="finance-button secondary" onClick={onClose}>Cancel</button><button className="finance-button" disabled={saving}>{saving ? 'Saving…' : 'Record consent'}</button></footer></form></FinanceModal>;
}

function CommissionDialog({ record, onClose, onSave }) {
  const [status, setStatus] = useState(record.paymentStatus || 'Estimated');
  const [confirmed, setConfirmed] = useState(record.confirmedCommission || record.estimatedCommission || '');
  const [adjustment, setAdjustment] = useState(record.adjustment || 0);
  const [reference, setReference] = useState(record.paymentReference || '');
  const [paymentDate, setPaymentDate] = useState(record.paymentDate ? toLocalDateInput(record.paymentDate) : '');
  const [error, setError] = useState(''); const [saving, setSaving] = useState(false);
  const submit = async (event) => { event.preventDefault(); if (['Confirmed', 'Paid'].includes(status) && !(Number(confirmed) >= 0)) { setError('Enter the reconciled payout amount.'); return; } if (status === 'Paid' && (!reference.trim() || !paymentDate)) { setError('Add a payment reference and date for a paid record.'); return; } setSaving(true); try { await onSave({ paymentStatus: status, confirmedCommission: ['Confirmed', 'Paid'].includes(status) ? Number(confirmed) : 0, adjustment: Number(adjustment) || 0, paymentReference: reference.trim(), paymentDate: paymentDate ? new Date(`${paymentDate}T12:00:00`) : null }); } catch (e) { setError(e?.message || 'Could not save this commission record.'); setSaving(false); } };
  return <FinanceModal title="Reconcile commission" onClose={onClose}><form className="finance-form" onSubmit={submit}><div className="finance-warning-box"><strong>Reconcile with partner records</strong><p>Only confirmed, reconciled commission counts as earned. Add payment details only when the payout has actually been received.</p></div><p className="finance-form-intro">Current estimate: {record.estimatedCommission == null ? 'No matching payout assumption is configured.' : formatMoney(record.estimatedCommission)}</p><FinanceField label="Payment status" required><select value={status} onChange={(e) => setStatus(e.target.value)}>{COMMISSION_STATUSES.map((item) => <option key={item}>{item}</option>)}</select></FinanceField>{['Confirmed', 'Paid'].includes(status) && <FinanceField label="Confirmed commission (₹)" required><input type="number" min="0" step="1" value={confirmed} onChange={(e) => setConfirmed(e.target.value)} required /></FinanceField>}<FinanceField label="Adjustment or reversal (₹)" hint="Optional"><input type="number" step="1" value={adjustment} onChange={(e) => setAdjustment(e.target.value)} /></FinanceField>{status === 'Paid' && <><FinanceField label="Payment reference" required><input maxLength="120" value={reference} onChange={(e) => setReference(e.target.value)} required /></FinanceField><FinanceField label="Payment date" required><input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} required /></FinanceField></>}{error && <div className="finance-error-banner">{error}</div>}<footer className="finance-form-actions"><button type="button" className="finance-button secondary" onClick={onClose}>Cancel</button><button className="finance-button" disabled={saving}>{saving ? 'Saving…' : 'Save reconciliation'}</button></footer></form></FinanceModal>;
}

export default function FinanceWorkspace({ user, permissions, onViewChange, isDarkMode, onThemeToggle }) {
  const uid = user?.uid || auth.currentUser?.uid;
  const [view, setView] = useState('overview');
  const [data, setData] = useState({ leads: [], followUps: [], applications: [], partners: [], commissionTerms: [], commissionRecords: [], consentRecords: [], auditEvents: [], callActivities: [] });
  const [loadError, setLoadError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [modal, setModal] = useState(null);
  const [selectedLeadId, setSelectedLeadId] = useState('');
  const [queryText, setQueryText] = useState('');
  const [filters, setFilters] = useState({ status: '', property: '', loan: '', source: '', agent: '', from: '', to: '' });
  const [sort, setSort] = useState({ key: 'updatedAt', direction: 'desc' });
  const [page, setPage] = useState(1);
  const [followFilter, setFollowFilter] = useState('Today');
  const [statusMessage, setStatusMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [applicationSearch, setApplicationSearch] = useState('');
  const [showDialerPreview, setShowDialerPreview] = useState(false);
  const [dialerError, setDialerError] = useState('');

  const openDialer = async () => {
    if (Capacitor.isNativePlatform()) {
      setDialerError('');
      try {
        void syncNativeAuthSession().catch((err) => {
          console.warn('Background native auth sync skipped:', err);
        });
        await NativeDialer.open({
          uid: uid || auth.currentUser?.uid || ''
        });
      } catch (error) {
        console.error('Could not prepare the native dialer session', error);
        setDialerError(error?.message || 'Could not launch dialer.');
      }
      return;
    }
    setShowDialerPreview(true);
  };

  useEffect(() => {
    if (!uid) return undefined;
    setLoaded(false); setLoadError('');
    return subscribeFinanceWorkspace(uid, (next) => { setData(next); setLoaded(true); }, (message) => { setLoadError(message); setLoaded(true); });
  }, [uid]);
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 60000); return () => window.clearInterval(timer); }, []);

  const selectedLead = data.leads.find((lead) => lead.id === selectedLeadId) || null;
  const metrics = useMemo(() => deriveFinanceMetrics({ ...data, now }), [data, now]);
  const filteredLeads = useMemo(() => {
    const term = queryText.trim().toLowerCase();
    return data.leads.filter((lead) => {
      const matchesText = !term || [lead.fullName, lead.mobile, lead.email, lead.propertyCity, lead.propertyLocality, lead.id].some((value) => String(value || '').toLowerCase().includes(term));
      const createdDate = dateOf(lead.createdAt);
      const fromDate = filters.from ? new Date(`${filters.from}T00:00:00`) : null;
      const toDate = filters.to ? new Date(`${filters.to}T23:59:59.999`) : null;
      return matchesText && (!filters.status || lead.status === filters.status)
        && (!filters.property || lead.propertyCategory === filters.property)
        && (!filters.loan || lead.loanCategory === filters.loan)
        && (!filters.source || lead.leadSource === filters.source)
        && (!filters.agent || lead.assignedAgentId === filters.agent)
        && (!fromDate || (createdDate && createdDate >= fromDate))
        && (!toDate || (createdDate && createdDate <= toDate));
    }).sort((a, b) => {
      const left = sort.key === 'fullName' ? String(a.fullName || '').toLowerCase() : dateOf(a[sort.key])?.getTime() || 0;
      const right = sort.key === 'fullName' ? String(b.fullName || '').toLowerCase() : dateOf(b[sort.key])?.getTime() || 0;
      return (left > right ? 1 : left < right ? -1 : 0) * (sort.direction === 'asc' ? 1 : -1);
    });
  }, [data.leads, filters, queryText, sort]);
  const pageCount = Math.max(1, Math.ceil(filteredLeads.length / PAGE_SIZE));
  const pageLeads = filteredLeads.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const upcomingFollowUps = data.followUps.filter((item) => !item.completed).sort((a, b) => (dateOf(a.followUpAt)?.getTime() || 0) - (dateOf(b.followUpAt)?.getTime() || 0));
  const followUpsByFilter = data.followUps.filter((item) => getFollowUpBucket(item, now) === followFilter).sort((a, b) => (dateOf(a.followUpAt)?.getTime() || 0) - (dateOf(b.followUpAt)?.getTime() || 0));
  const matchedApplications = data.applications.filter((application) => !applicationSearch || [application.partnerName, application.lenderName, application.partnerReference, data.leads.find((lead) => lead.id === application.leadId)?.fullName].some((value) => String(value || '').toLowerCase().includes(applicationSearch.toLowerCase())));

  const handle = async (operation, success) => {
    setActionError(''); setStatusMessage(''); setBusy(true);
    try { await operation(); if (success) setStatusMessage(success); setModal(null); }
    catch (error) { setActionError(error?.message || 'That change could not be saved. Please try again.'); }
    finally { setBusy(false); }
  };
  const changeLeadStatus = async (lead, nextStatus, statusSource = 'Internal') => {
    if (nextStatus === lead.status) return;
    if (!canTransitionFinanceLead(lead.status, nextStatus, lead)) { setActionError('That status change is not available. Record partner referral consent before moving the lead forward.'); return; }
    const partnerStatus = ['Approved', 'Disbursed'].includes(nextStatus);
    if (partnerStatus && !['Partner reported', 'Partner confirmed'].includes(statusSource)) { setActionError('Approval and disbursal must be marked as partner-reported or partner-confirmed.'); return; }
    if (['Referred to Partner', 'Application Submitted', 'Under Review', 'Approved', 'Disbursed', 'Rejected'].includes(nextStatus)) { setActionError('Record partner referrals and application milestones from the related application.'); return; }
    await handle(() => updateFinanceLead(uid, lead.id, { status: nextStatus, statusSource }), 'Lead status updated.');
  };
  const grantConsent = async (date) => {
    await grantFinanceConsent(uid, selectedLead.id, date);
    setModal(null); setStatusMessage('Customer referral consent recorded.');
  };
  const createRecord = (application) => handle(() => createCommissionRecord(uid, application, data.commissionTerms), 'Commission estimate added to the ledger.');

  if (!uid) return <main className="finance-workspace"><EmptyState title="Sign in to use Finance CRM" body="Your finance records are private to your signed-in account." /></main>;
  if (!loaded) return <main className="finance-workspace"><div className="finance-loading"><span className="finance-spinner" />Loading your finance workspace…</div></main>;

  return <main className={`finance-workspace${isDarkMode ? ' finance-dark' : ''}`}>
    <aside className="finance-sidebar"><div className="finance-sidebar-brand"><span><HandCoins size={21} /></span><div><strong>Finance</strong><small>Individual agent workspace</small></div></div><nav aria-label="Finance CRM sections">{NAV.map(({ id, label, icon: Icon }) => <button key={id} type="button" className={`finance-nav-item${view === id ? ' active' : ''}`} onClick={() => { setView(id); setSelectedLeadId(''); setActionError(''); }}><Icon size={18} /><span>{label}</span>{id === 'followups' && upcomingFollowUps.filter((item) => getFollowUpBucket(item, now) === 'Overdue').length > 0 && <b>{upcomingFollowUps.filter((item) => getFollowUpBucket(item, now) === 'Overdue').length}</b>}</button>)}</nav><div className="finance-sidebar-foot"><ShieldCheck size={16} /><span>Private to your account</span></div></aside>
    <div className="finance-main">
      {loadError && <div className="finance-error-banner" role="alert"><CircleAlert size={17} />{loadError}</div>}
      {dialerError && <div className="finance-error-banner" role="alert"><CircleAlert size={17} />{dialerError}</div>}
      {actionError && <div className="finance-error-banner" role="alert"><CircleAlert size={17} />{actionError}<button type="button" onClick={() => setActionError('')} aria-label="Dismiss">×</button></div>}
      {statusMessage && <div className="finance-success-banner" role="status"><Check size={17} />{statusMessage}<button type="button" onClick={() => setStatusMessage('')} aria-label="Dismiss">×</button></div>}

      {view === 'overview' && <>
        <SectionHeader eyebrow="YOUR FINANCE PIPELINE" title="Overview" description="Track customer enquiries, partner referrals, and follow-up work." actionLabel="Add lead" onAction={() => setModal({ type: 'lead' })} />
        <div className="finance-disclaimer"><ShieldCheck size={17} /><span>Zinoo is your internal CRM. Loan outcomes are recorded manually and are not live partner data or financial advice.</span></div>
        <div className="finance-metrics-grid">
          <MetricCard label="Total Leads" value={metrics.totalLeads} icon={Users} />
          <MetricCard label="New Leads" value={metrics.newLeads} icon={UserRound} tone="blue" />
          <MetricCard label="Contacted" value={metrics.contacted} icon={Activity} tone="violet" />
          <MetricCard label="Qualified" value={metrics.qualified} icon={Check} tone="green" />
          <MetricCard label="Applications Submitted" value={metrics.applicationsSubmitted} icon={FileText} tone="blue" />
          <MetricCard label="Loans Disbursed" value={metrics.loansDisbursed} icon={HandCoins} tone="green" />
          <MetricCard label="Follow-ups Due Today" value={metrics.followUpsDueToday} icon={Clock3} tone="amber" />
          <MetricCard label="Expected Commission" value={formatMoney(metrics.expectedCommission, true)} icon={BadgeIndianRupee} tone="violet" note="Estimate from configured terms only" />
        </div>
        <div className="finance-overview-grid"><section className="finance-card finance-overview-leads"><div className="finance-card-heading"><div><h2>Recent leads</h2><p>Latest customer enquiries</p></div><button type="button" className="finance-text-link" onClick={() => setView('leads')}>View all</button></div><LeadTable leads={data.leads.slice(0, 5)} onOpen={(lead) => { setSelectedLeadId(lead.id); setView('leads'); }} compact /></section>
          <section className="finance-card"><div className="finance-card-heading"><div><h2>Upcoming follow-ups</h2><p>Overdue items appear first</p></div><button type="button" className="finance-icon-button" aria-label="Add follow-up" onClick={() => setModal({ type: 'followup' })}><Plus size={18} /></button></div>{upcomingFollowUps.length ? <div className="finance-compact-list">{upcomingFollowUps.slice(0, 5).map((followUp) => <button key={followUp.id} type="button" className="finance-compact-row" onClick={() => { setView('followups'); setFollowFilter(getFollowUpBucket(followUp, now)); }}><span className={`finance-mini-date ${getFollowUpBucket(followUp, now) === 'Overdue' ? 'overdue' : ''}`}>{formatDate(followUp.followUpAt, { day: 'numeric', month: 'short' })}</span><span><strong>{data.leads.find((lead) => lead.id === followUp.leadId)?.fullName || 'Lead'}</strong><small>{followUp.purpose} · {formatDate(followUp.followUpAt, { hour: 'numeric', minute: '2-digit' })}</small></span><ChevronDown size={16} /></button>)}</div> : <p className="finance-inline-empty">No follow-ups scheduled.</p>}</section>
        </div>
        <div className="finance-overview-grid"><section className="finance-card"><div className="finance-card-heading"><div><h2>Leads by status</h2><p>Current pipeline mix</p></div></div><div className="finance-bars">{FINANCE_LEAD_STATUSES.filter((status) => data.leads.some((lead) => lead.status === status)).slice(0, 8).map((status) => { const count = data.leads.filter((lead) => lead.status === status).length; const max = Math.max(...data.leads.map((lead) => data.leads.filter((item) => item.status === lead.status).length), 1); return <div className="finance-bar-row" key={status}><span>{status}</span><div><i style={{ width: `${Math.max(8, count / max * 100)}%` }} /></div><b>{count}</b></div>})}{!data.leads.length && <p className="finance-inline-empty">Status totals will appear when you add leads.</p>}</div></section>
          <section className="finance-card"><div className="finance-card-heading"><div><h2>Lead sources</h2><p>Where enquiries come from</p></div></div>{data.leads.length ? <div className="finance-source-list">{[...new Set(data.leads.map((lead) => lead.leadSource).filter(Boolean))].map((source) => <div key={source}><span>{source}</span><b>{data.leads.filter((lead) => lead.leadSource === source).length}</b></div>)}</div> : <p className="finance-inline-empty">Source breakdown will appear when you add leads.</p>}</section>
        </div>
        <section className="finance-card"><div className="finance-card-heading"><div><h2>Recently updated applications</h2><p>Manual records from your authorised partner process</p></div><button type="button" className="finance-text-link" onClick={() => setView('applications')}>View applications</button></div>{data.applications.length ? <ApplicationTable applications={data.applications.slice(0, 5)} leads={data.leads} terms={data.commissionTerms} records={data.commissionRecords} onUpdate={(application) => setModal({ type: 'applicationStatus', application })} onCreateCommission={createRecord} /> : <EmptyState icon={FileText} title="No applications recorded" body="Application activity will show here after you record a consented partner referral." />}</section>
      </>}

      {view === 'leads' && !selectedLead && <><SectionHeader eyebrow="CUSTOMER ENQUIRIES" title="Leads" description="Search and manage your property-buyer financing enquiries." actionLabel="Add lead" onAction={() => setModal({ type: 'lead' })} /><div className="finance-toolbar"><label className="finance-search"><Search size={18} /><input value={queryText} onChange={(e) => { setQueryText(e.target.value); setPage(1); }} placeholder="Search name, mobile, email or location" /></label><button type="button" className="finance-filter-toggle" onClick={() => document.getElementById('finance-lead-filters')?.classList.toggle('open')}><ArrowDownUp size={16} /> Filters</button></div><div id="finance-lead-filters" className="finance-filter-row">
        <select aria-label="Filter by status" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}><option value="">All statuses</option>{FINANCE_LEAD_STATUSES.map((status) => <option key={status}>{status}</option>)}</select>
        <select aria-label="Filter by property category" value={filters.property} onChange={(e) => setFilters({ ...filters, property: e.target.value })}><option value="">All property types</option>{['Flat', 'House', 'Plot', 'Office', 'Other'].map((item) => <option key={item}>{item}</option>)}</select>
        <select aria-label="Filter by loan category" value={filters.loan} onChange={(e) => setFilters({ ...filters, loan: e.target.value })}><option value="">All loan types</option>{LOAN_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select>
        <select aria-label="Filter by source" value={filters.source} onChange={(e) => setFilters({ ...filters, source: e.target.value })}><option value="">All lead sources</option>{[...new Set(data.leads.map((lead) => lead.leadSource).filter(Boolean))].map((item) => <option key={item}>{item}</option>)}</select>
        <select aria-label="Filter by assigned agent" value={filters.agent} onChange={(e) => setFilters({ ...filters, agent: e.target.value })}><option value="">All agents</option><option value={uid}>Me</option></select>
        <label>From <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} /></label><label>To <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} /></label>
        <label className="finance-sort-select">Sort <select value={`${sort.key}:${sort.direction}`} onChange={(e) => { const [key, direction] = e.target.value.split(':'); setSort({ key, direction }); }}><option value="updatedAt:desc">Recently updated</option><option value="createdAt:desc">Newest first</option><option value="createdAt:asc">Oldest first</option><option value="fullName:asc">Name A–Z</option></select></label>
      </div><section className="finance-card finance-lead-list"><div className="finance-table-meta">{filteredLeads.length} lead{filteredLeads.length === 1 ? '' : 's'}{data.leads.length > 0 && <span>Sorted and filtered on your records</span>}</div>{filteredLeads.length ? <><LeadTable leads={pageLeads} onOpen={(lead) => setSelectedLeadId(lead.id)} /><div className="finance-pagination"><span>Page {page} of {pageCount}</span><div><button type="button" className="finance-button small secondary" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button><button type="button" className="finance-button small secondary" disabled={page >= pageCount} onClick={() => setPage((current) => current + 1)}>Next</button></div></div></> : <EmptyState title="No matching leads" body={data.leads.length ? 'Try changing the search or filters.' : 'Your finance CRM is ready. Add a lead when a customer asks for financing support.'} action={!data.leads.length ? 'Add lead' : undefined} onAction={() => setModal({ type: 'lead' })} />}</section></>}

      {view === 'leads' && selectedLead && <section className="finance-lead-detail"><div className="finance-detail-top"><button type="button" className="finance-text-link" onClick={() => setSelectedLeadId('')}>← Back to leads</button><button type="button" className="finance-button secondary" onClick={() => setModal({ type: 'lead', lead: selectedLead })}>Edit details</button></div><div className="finance-detail-heading"><div><p className="finance-eyebrow">LEAD ID · {selectedLead.id.slice(0, 10).toUpperCase()}</p><h1>{selectedLead.fullName}</h1><p className="finance-page-description">Created {formatDate(selectedLead.createdAt)} · Last updated {formatDate(selectedLead.updatedAt)}</p></div><StatusBadge value={selectedLead.status} /></div><div className="finance-detail-grid"><section className="finance-card"><h2>Customer details</h2><dl><div><dt>Mobile</dt><dd>{selectedLead.mobile}</dd></div><div><dt>Email</dt><dd>{selectedLead.email || 'Not provided'}</dd></div><div><dt>Preferred contact</dt><dd>{selectedLead.preferredContactMethod}{selectedLead.preferredContactTime ? ` · ${selectedLead.preferredContactTime}` : ''}</dd></div><div><dt>Lead source</dt><dd>{selectedLead.leadSource}</dd></div><div><dt>Assigned agent</dt><dd>{selectedLead.assignedAgentName || 'Me'}</dd></div></dl></section><section className="finance-card"><h2>Property requirements</h2><dl><div><dt>Category / transaction</dt><dd>{selectedLead.propertyCategory} · {selectedLead.transactionType}</dd></div><div><dt>Location</dt><dd>{[selectedLead.propertyLocality, selectedLead.propertyCity].filter(Boolean).join(', ') || 'Not provided'}</dd></div><div><dt>Approx. value</dt><dd>{selectedLead.propertyValue ? formatMoney(selectedLead.propertyValue) : 'Not provided'}</dd></div><div><dt>Status</dt><dd>{selectedLead.propertyStatus}</dd></div><div><dt>Listing reference</dt><dd>{selectedLead.propertyListingId || 'Not linked'}</dd></div></dl></section><section className="finance-card"><h2>Loan requirements</h2><dl><div><dt>Category</dt><dd>{selectedLead.loanCategory}</dd></div><div><dt>Requested amount</dt><dd>{formatMoney(selectedLead.desiredLoanAmount)}</dd></div><div><dt>Down payment</dt><dd>{selectedLead.downPayment ? formatMoney(selectedLead.downPayment) : 'Not provided'}</dd></div><div><dt>Employment</dt><dd>{selectedLead.employmentCategory}</dd></div><div><dt>Income range</dt><dd>{selectedLead.incomeRange || 'Not provided'}</dd></div><div><dt>Preferred lender</dt><dd>{selectedLead.preferredLender || 'Not specified'}</dd></div></dl>{selectedLead.additionalNotes && <p className="finance-detail-note">{selectedLead.additionalNotes}</p>}<p className="finance-disclaimer small">Customer-provided, preliminary details. Not verified underwriting information.</p></section><section className="finance-card"><h2>Consent and status</h2><dl><div><dt>Partner referral consent</dt><dd><StatusBadge value={selectedLead.consentStatus === 'obtained' ? 'Obtained' : selectedLead.consentStatus === 'revoked' ? 'Revoked' : 'Not obtained'} /></dd></div><div><dt>Consent date</dt><dd>{formatDateTime(selectedLead.consentObtainedAt)}</dd></div><div><dt>Purpose and notice</dt><dd>{selectedLead.consentPurpose || 'Partner referral consent not recorded'}{selectedLead.consentNoticeVersion && <small>{selectedLead.consentNoticeVersion}</small>}</dd></div><div><dt>Current status recorded as</dt><dd>{selectedLead.statusSource || 'Internal'}</dd></div></dl><div className="finance-detail-actions">{selectedLead.consentStatus !== 'obtained' ? <button type="button" className="finance-button secondary" onClick={() => setModal({ type: 'consent' })}>Record consent</button> : <button type="button" className="finance-button danger subtle" onClick={() => { if (window.confirm('Record that the customer revoked partner referral consent?')) void handle(() => revokeFinanceConsent(uid, selectedLead.id), 'Consent revocation recorded.'); }}>Record revocation</button>}<label className="finance-status-control"><span>Update lead status</span><select value={selectedLead.status} onChange={(e) => changeLeadStatus(selectedLead, e.target.value)}>{FINANCE_LEAD_STATUSES.filter((item) => !['Referred to Partner', 'Application Submitted', 'Under Review', 'Approved', 'Disbursed', 'Rejected'].includes(item) || item === selectedLead.status).map((item) => <option key={item}>{item}</option>)}</select></label></div></section></div>
        <section className="finance-card"><div className="finance-card-heading"><div><h2>Follow-up history</h2><p>Appointments and outcomes for this lead</p></div><button type="button" className="finance-button small" onClick={() => setModal({ type: 'followup', leadId: selectedLead.id })}><Plus size={15} /> Schedule</button></div>{data.followUps.filter((item) => item.leadId === selectedLead.id).length ? <div className="finance-history-list">{data.followUps.filter((item) => item.leadId === selectedLead.id).map((item) => <article key={item.id}><span className={`finance-mini-date ${getFollowUpBucket(item, now) === 'Overdue' ? 'overdue' : ''}`}>{formatDateTime(item.followUpAt)}</span><div><strong>{item.purpose}</strong><p>{item.completed ? item.outcome || 'Completed' : item.notes || 'Scheduled'}{item.nextFollowUpAt && <small> · Next: {formatDateTime(item.nextFollowUpAt)}</small>}</p></div><StatusBadge value={item.completed ? 'Completed' : getFollowUpBucket(item, now)} /></article>)}</div> : <p className="finance-inline-empty">No follow-up history yet.</p>}</section>
        <section className="finance-card"><div className="finance-card-heading"><div><h2>Applications</h2><p>Each referral has its own tracking record.</p></div><button type="button" className="finance-button small" disabled={!canReferFinanceLead(selectedLead) || !['Qualified', 'Documents Pending', 'Referred to Partner', 'Application Submitted', 'Under Review', 'Approved', 'Disbursed'].includes(selectedLead.status)} onClick={() => setModal({ type: 'application', leadId: selectedLead.id })}><Plus size={15} /> Record referral</button></div>{data.applications.filter((item) => item.leadId === selectedLead.id).length ? <ApplicationTable applications={data.applications.filter((item) => item.leadId === selectedLead.id)} leads={data.leads} terms={data.commissionTerms} records={data.commissionRecords} onUpdate={(application) => setModal({ type: 'applicationStatus', application })} onCreateCommission={createRecord} /> : <p className="finance-inline-empty">No partner applications recorded.</p>}</section>
      </section>}

      {view === 'dialer' && <>
        <SectionHeader eyebrow="CELLULAR CALL ACTIVITY" title="Dialer" description="Review your calls linked to Zinoo CRM leads and follow-ups." actionLabel="Open Zinoo dialer" onAction={openDialer} />
        <div className="finance-disclaimer"><Phone size={17} /><span>Open Zinoo dialer on web to preview the mobile layout. Calls and default-phone settings are available in the Android app.</span></div>
        <section className="finance-card">
          <div className="finance-card-heading"><div><h2>Recent calls</h2><p>Visible only to the agent who recorded them. Call audio is never collected.</p></div></div>
          {data.callActivities.length ? <div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>Contact</th><th>Direction / time</th><th>Technical status</th><th>Outcome</th><th>Notes</th><th>Follow-up</th></tr></thead><tbody>{data.callActivities.map((call) => {
            const lead = call.leadCollection === 'financeLeads' ? data.leads.find((item) => item.id === call.leadId) : null;
            return <tr key={call.id}><td><strong>{call.leadName || call.phoneNumberNormalized}</strong><small>{call.leadId ? (lead?.fullName || 'CRM lead') : 'Unlinked call'} · {call.phoneNumberNormalized}</small>{call.leadCollection === 'financeLeads' && call.leadId && <button type="button" className="finance-text-link" onClick={() => { setSelectedLeadId(call.leadId); setView('leads'); }}>Open lead</button>}</td><td>{call.direction}<small>{formatDateTime(call.startedAt)}</small></td><td><StatusBadge value={call.callStatus} /><small>{Number(call.durationSeconds) || 0}s</small></td><td>{call.outcome || '—'}</td><td>{call.notes || '—'}</td><td>{formatDateTime(call.followUpAt)}</td></tr>;
          })}</tbody></table></div> : <EmptyState icon={Phone} title="No synced calls yet" body="Calls made or received while Zinoo is the default phone app will appear after their metadata syncs." action="Open Zinoo dialer" onAction={openDialer} />}
        </section>
      </>}

      {view === 'followups' && <><SectionHeader eyebrow="CUSTOMER CONTACT" title="Follow-ups" description="Keep conversations organized with a simple, low-noise work queue." actionLabel="Schedule follow-up" onAction={() => setModal({ type: 'followup' })} /><div className="finance-followup-tabs">{['Today', 'Overdue', 'Upcoming', 'Completed'].map((label) => <button type="button" key={label} className={followFilter === label ? 'active' : ''} onClick={() => setFollowFilter(label)}>{label}<b>{data.followUps.filter((item) => getFollowUpBucket(item, now) === label).length}</b></button>)}</div><section className="finance-card">{followUpsByFilter.length ? <div className="finance-followup-list">{followUpsByFilter.map((item) => { const lead = data.leads.find((entry) => entry.id === item.leadId); return <article key={item.id} className={getFollowUpBucket(item, now) === 'Overdue' ? 'overdue' : ''}><div className="finance-followup-date"><strong>{formatDate(item.followUpAt, { day: 'numeric', month: 'short' })}</strong><span>{formatDate(item.followUpAt, { hour: 'numeric', minute: '2-digit' })}</span></div><div className="finance-followup-info"><button type="button" className="finance-name-link" onClick={() => { setSelectedLeadId(item.leadId); setView('leads'); }}>{lead?.fullName || 'Lead unavailable'}</button><span>{lead?.mobile || ''} · {item.purpose}</span>{item.notes && <p>{item.notes}</p>}{item.completed && item.outcome && <p className="finance-followup-outcome">Outcome: {item.outcome}</p>}</div><div className="finance-followup-actions"><StatusBadge value={item.completed ? 'Completed' : getFollowUpBucket(item, now)} />{!item.completed && <button type="button" className="finance-button small secondary" onClick={() => setModal({ type: 'completeFollowup', followUp: item })}>Complete</button>}</div></article>; })}</div> : <EmptyState icon={CalendarClock} title={`No ${followFilter.toLowerCase()} follow-ups`} body={followFilter === 'Overdue' ? 'You are clear of overdue follow-ups.' : 'Schedule a follow-up when you agree a next step with a customer.'} action={followFilter !== 'Completed' ? 'Schedule follow-up' : undefined} onAction={() => setModal({ type: 'followup' })} />}</section></>}

      {view === 'applications' && <><SectionHeader eyebrow="PARTNER REFERRAL TRACKING" title="Loan applications" description="Manually track each referral through the partner’s approved process." actionLabel="Record referral" onAction={() => setModal({ type: 'application' })} /><div className="finance-disclaimer"><ShieldCheck size={17} /><span>Statuses below are entered by you. No PB Connect, bank, or NBFC integration is active here.</span></div><label className="finance-search application-search"><Search size={18} /><input value={applicationSearch} onChange={(e) => setApplicationSearch(e.target.value)} placeholder="Search partner, reference or customer" /></label><section className="finance-card">{matchedApplications.length ? <ApplicationTable applications={matchedApplications} leads={data.leads} terms={data.commissionTerms} records={data.commissionRecords} onUpdate={(application) => setModal({ type: 'applicationStatus', application })} onCreateCommission={createRecord} /> : <EmptyState icon={FileText} title="No applications found" body="Applications can be added for a lead after the customer has consented to a partner referral." action={data.leads.length && data.partners.length ? 'Record referral' : undefined} onAction={() => setModal({ type: 'application' })} />}</section><section className="finance-card"><div className="finance-card-heading"><div><h2>Commission ledger</h2><p>Estimates use only your own configured payout terms. Confirmed and paid amounts are reconciled separately.</p></div></div>{data.commissionRecords.length ? <div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>Application</th><th>Partner</th><th>Eligible disbursal</th><th>Estimate</th><th>Confirmed</th><th>Status</th><th>Payment ref</th><th></th></tr></thead><tbody>{data.commissionRecords.map((record) => <tr key={record.id}><td>APP-{record.applicationId.slice(0, 7).toUpperCase()}<small>{formatDate(record.createdAt)}</small></td><td>{record.partnerName}</td><td>{formatMoney(record.eligibleDisbursedAmount, true)}</td><td>{record.estimatedCommission == null ? 'Unconfigured' : formatMoney(record.estimatedCommission, true)}</td><td>{['Confirmed', 'Paid'].includes(record.paymentStatus) ? formatMoney(record.confirmedCommission, true) : '—'}</td><td><StatusBadge value={record.paymentStatus} /></td><td>{record.paymentReference || '—'}</td><td><button className="finance-button small secondary" type="button" onClick={() => setModal({ type: 'commission', record })}>Reconcile</button></td></tr>)}</tbody></table></div> : <EmptyState icon={WalletCards} title="No commission records" body="A commission estimate can be added after a partner-confirmed disbursal. Payout terms must be configured first to calculate an estimate." />}</section></>}

      {view === 'partners' && <><SectionHeader eyebrow="YOUR AUTHORISED CONTACTS" title="Partners" description="Record loan distribution partners you have personally onboarded or are considering." actionLabel="Add partner" onAction={() => setModal({ type: 'partner' })} /><div className="finance-warning-box standalone"><strong>Agent records only</strong><p>These entries do not represent a Zinoo partnership. Do not store partner logins, passwords, confidential agreements, or private information you are not authorised to retain.</p></div>{data.partners.length ? <div className="finance-partner-grid">{data.partners.map((partner) => <article className="finance-partner-card" key={partner.id}><div className="finance-partner-top"><span className="finance-partner-icon"><Building2 size={19} /></span><StatusBadge value={partner.onboardingStatus} /></div><h2>{partner.name}</h2><p>{partner.partnerType}</p><div className="finance-partner-tags">{(partner.loanCategories || []).slice(0, 4).map((category) => <span key={category}>{category}</span>)}{!partner.loanCategories?.length && <span>No categories listed</span>}</div><dl><div><dt>Agreement reference</dt><dd>{partner.agreementReference || 'Not recorded'}</dd></div><div><dt>Valid to</dt><dd>{formatDate(partner.agreementValidTo)}</dd></div></dl><button type="button" className="finance-button small secondary" onClick={() => setModal({ type: 'partner', partner })}>Edit record</button></article>)}</div> : <section className="finance-card"><EmptyState icon={Building2} title="No partners added" body="Add a partner only after you have a legitimate, authorised agent relationship to record." action="Add partner" onAction={() => setModal({ type: 'partner' })} /></section>}</>}

      {view === 'settings' && <><SectionHeader eyebrow="PAYOUT ASSUMPTIONS" title="Settings" description="Configure effective commission terms from your own contractual source." actionLabel="Add payout assumption" onAction={() => setModal({ type: 'terms' })} /><div className="finance-warning-box standalone"><strong>No default rates</strong><p>Only configure a payout basis you are authorised to use. Expected commission is an estimate based on confirmed disbursal data and the applicable effective term; it is not earned or paid revenue.</p></div><section className="finance-card">{data.commissionTerms.length ? <div className="finance-table-wrap"><table className="finance-table"><thead><tr><th>Partner</th><th>Loan category</th><th>Basis</th><th>Effective dates</th><th>Source reference</th><th></th></tr></thead><tbody>{data.commissionTerms.map((term) => <tr key={term.id}><td>{term.partnerName}</td><td>{term.loanCategory}</td><td>{term.basis === 'percentage' ? `${term.ratePercent}% of confirmed disbursal` : `${formatMoney(term.fixedPayout)} fixed`}</td><td>{term.effectiveFrom}{term.effectiveTo ? ` to ${term.effectiveTo}` : ' onward'}</td><td>{term.agreementReference || 'Not recorded'}</td><td><button type="button" className="finance-button small secondary" onClick={() => setModal({ type: 'terms', term })}>Edit</button></td></tr>)}</tbody></table></div> : <EmptyState icon={BadgeIndianRupee} title="No payout assumptions configured" body="Expected commission will remain ₹0 until you enter a partner-specific rate or fixed payout with its effective dates and source reference." action="Configure terms" onAction={() => setModal({ type: 'terms' })} />}</section><section className="finance-card"><div className="finance-card-heading"><div><h2>Commission summary</h2><p>Estimates, confirmed, paid, and reversed amounts remain distinct.</p></div></div><div className="finance-metrics-grid compact"><MetricCard label="Expected estimate" value={formatMoney(metrics.expectedCommission)} icon={BadgeIndianRupee} tone="violet" note="Configured estimates only" /><MetricCard label="Confirmed / paid" value={formatMoney(metrics.earnedCommission)} icon={Check} tone="green" note="Reconciled commission records" /><MetricCard label="Open payout records" value={data.commissionRecords.filter((item) => ['Estimated', 'Pending'].includes(item.paymentStatus)).length} icon={WalletCards} tone="amber" /></div></section></>}
    </div>

    {showDialerPreview && <ZinooDialerPreview leads={data.leads} callActivities={data.callActivities} onClose={() => setShowDialerPreview(false)} />}
    {busy && <div className="finance-saving-indicator" role="status"><span className="finance-spinner" />Saving your changes…</div>}
    {modal?.type === 'lead' && <FinanceLeadForm uid={uid} profileName={user?.displayName || user?.email || ''} lead={modal.lead} onClose={() => setModal(null)} onSaved={() => { setModal(null); setStatusMessage(modal.lead ? 'Lead details updated.' : 'Lead saved.'); }} />}
    {modal?.type === 'followup' && <FinanceFollowUpForm uid={uid} leads={data.leads} leadId={modal.leadId || ''} onClose={() => setModal(null)} onSaved={() => { setModal(null); setStatusMessage('Follow-up scheduled.'); }} />}
    {modal?.type === 'application' && <FinanceApplicationForm uid={uid} leads={data.leads} partners={data.partners.filter((partner) => partner.onboardingStatus === 'Active')} fixedLeadId={modal.leadId || ''} onClose={() => setModal(null)} onSaved={() => { setModal(null); setStatusMessage('Partner referral record saved.'); }} />}
    {modal?.type === 'partner' && <FinancePartnerForm uid={uid} partner={modal.partner} onClose={() => setModal(null)} onSaved={() => { setModal(null); setStatusMessage(modal.partner ? 'Partner record updated.' : 'Partner record saved.'); }} />}
    {modal?.type === 'terms' && <FinanceTermsForm uid={uid} partners={data.partners} term={modal.term} onClose={() => setModal(null)} onSaved={() => { setModal(null); setStatusMessage('Payout assumption saved.'); }} />}
    {modal?.type === 'completeFollowup' && <FollowUpDialog followUp={modal.followUp} onClose={() => setModal(null)} onSave={(outcome, nextDate) => handle(() => completeFinanceFollowUp(uid, modal.followUp.id, outcome, nextDate), 'Follow-up completed.')} />}
    {modal?.type === 'applicationStatus' && <ApplicationStatusDialog application={modal.application} onClose={() => setModal(null)} onSave={(updates) => handle(() => updateFinanceApplication(uid, modal.application.id, updates, modal.application.leadId), 'Application status updated.')} />}
    {modal?.type === 'consent' && <ConsentDialog onClose={() => setModal(null)} onSave={grantConsent} />}
    {modal?.type === 'commission' && <CommissionDialog record={modal.record} onClose={() => setModal(null)} onSave={(updates) => handle(() => updateCommissionRecord(uid, modal.record.id, updates), 'Commission record reconciled.')} />}
  </main>;
}
