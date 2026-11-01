import React, { useState } from 'react';
import { X } from 'lucide-react';
import {
  CONTACT_METHODS, EMPLOYMENT_CATEGORIES, FINANCE_CONSENT_NOTICE_VERSION,
  FINANCE_LEAD_SOURCES, FINANCE_CONSENT_PURPOSE, LOAN_CATEGORIES,
  PARTNER_STATUSES, PARTNER_TYPES, PROPERTY_CATEGORIES, PROPERTY_STATUSES,
  TRANSACTION_TYPES, validateFinanceLead
} from '../../utils/financeCrm';
import {
  createFinanceApplication, createFinanceFollowUp, createFinanceLead, findFinanceLeadDuplicates,
  saveFinancePartner, saveFinanceCommissionTerms, updateFinanceLead
} from '../../services/financeCrmService';

const toLocalDateInput = (date = new Date()) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};
const toLocalDateTimeInput = (date = new Date()) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};

export function FinanceModal({ title, onClose, children, wide = false }) {
  return <div className="finance-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className={`finance-modal${wide ? ' finance-modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
      <header className="finance-modal-header"><div><p className="finance-eyebrow">FINANCE CRM</p><h2>{title}</h2></div><button type="button" className="finance-icon-button" aria-label="Close" onClick={onClose}><X size={20} /></button></header>
      {children}
    </section>
  </div>;
}

function Field({ label, name, error, children, required = false, hint }) {
  return <label className={`finance-field${error ? ' has-error' : ''}`}>
    <span>{label}{required && <i aria-hidden="true"> *</i>}</span>{children}
    {hint && <small>{hint}</small>}{error && <small className="finance-field-error">{error}</small>}
  </label>;
}

const leadInitial = (lead) => lead ? ({
  fullName: lead.fullName || '', mobile: lead.mobile || '', email: lead.email || '',
  preferredContactMethod: lead.preferredContactMethod || 'Phone', preferredContactTime: lead.preferredContactTime || '',
  leadSource: lead.leadSource || 'Direct enquiry', propertyCategory: lead.propertyCategory || 'Flat',
  transactionType: lead.transactionType || 'New purchase', propertyCity: lead.propertyCity || '',
  propertyLocality: lead.propertyLocality || '', propertyValue: lead.propertyValue || '',
  propertyListingId: lead.propertyListingId || '', propertyStatus: lead.propertyStatus || 'Searching',
  loanCategory: lead.loanCategory || 'Home Loan', desiredLoanAmount: lead.desiredLoanAmount || '',
  downPayment: lead.downPayment || '', employmentCategory: lead.employmentCategory || 'Salaried',
  incomeRange: lead.incomeRange || '', preferredLender: lead.preferredLender || '',
  additionalNotes: lead.additionalNotes || '', consentStatus: 'not_obtained',
  consentObtainedAt: '', consentConfirmed: false
}) : ({
  fullName: '', mobile: '', email: '', preferredContactMethod: 'Phone', preferredContactTime: '',
  leadSource: 'Direct enquiry', propertyCategory: 'Flat', transactionType: 'New purchase',
  propertyCity: '', propertyLocality: '', propertyValue: '', propertyListingId: '',
  propertyStatus: 'Searching', loanCategory: 'Home Loan', desiredLoanAmount: '',
  downPayment: '', employmentCategory: 'Salaried', incomeRange: '', preferredLender: '',
  additionalNotes: '', consentStatus: 'not_obtained', consentObtainedAt: '', consentConfirmed: false
});

export function FinanceLeadForm({ uid, profileName, lead, onClose, onSaved }) {
  const [values, setValues] = useState(() => leadInitial(lead));
  const [errors, setErrors] = useState({});
  const [duplicates, setDuplicates] = useState([]);
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const set = (name, value) => { setAllowDuplicate(false); setDuplicates([]); setValues((current) => ({ ...current, [name]: value })); };
  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = validateFinanceLead(values);
    setErrors(nextErrors);
    setErrorMessage('');
    if (Object.keys(nextErrors).length) return;
    setSaving(true);
    try {
      if (!lead && !allowDuplicate) {
        const matches = await findFinanceLeadDuplicates(uid, values.mobile);
        if (matches.length) {
          setDuplicates(matches);
          setSaving(false);
          return;
        }
      }
      const normalized = { ...values, consentStatus: values.consentConfirmed ? 'obtained' : 'not_obtained' };
      if (lead) {
        delete normalized.consentStatus;
        delete normalized.consentConfirmed;
        delete normalized.consentObtainedAt;
        await updateFinanceLead(uid, lead.id, normalized);
      } else await createFinanceLead(uid, normalized, profileName);
      onSaved();
    } catch (error) {
      setErrorMessage(error?.message || 'We could not save this lead. Your entries are still here.');
    } finally { setSaving(false); }
  };
  const select = (name, options, required = true) => <select value={values[name]} onChange={(e) => set(name, e.target.value)} required={required}>{options.map((option) => <option key={option}>{option}</option>)}</select>;
  const input = (name, props = {}) => <input value={values[name]} onChange={(e) => set(name, e.target.value)} {...props} />;
  return <FinanceModal title={lead ? 'Edit lead details' : 'Add a finance lead'} onClose={onClose} wide>
    <form className="finance-form" onSubmit={submit}>
      <p className="finance-form-intro">Record customer-provided information for your own follow-up. These details are preliminary and do not indicate loan eligibility or approval.</p>
      {!lead && <section className="finance-form-section"><h3>Customer details</h3><div className="finance-form-grid">
        <Field label="Full name" name="fullName" required error={errors.fullName}>{input('fullName', { autoComplete: 'name', maxLength: 120, required: true })}</Field>
        <Field label="Mobile number" name="mobile" required error={errors.mobile}>{input('mobile', { type: 'tel', autoComplete: 'tel', maxLength: 16, required: true, placeholder: '+91 98765 43210' })}</Field>
        <Field label="Email address" error={errors.email} hint="Optional">{input('email', { type: 'email', autoComplete: 'email', maxLength: 160 })}</Field>
        <Field label="Preferred contact method" required error={errors.preferredContactMethod}>{select('preferredContactMethod', CONTACT_METHODS)}</Field>
        <Field label="Preferred contact time" hint="Optional">{input('preferredContactTime', { maxLength: 80, placeholder: 'For example, weekdays after 5 PM' })}</Field>
        <Field label="Lead source" required error={errors.leadSource}>{select('leadSource', FINANCE_LEAD_SOURCES)}</Field>
      </div>
        <div className="finance-consent-box"><strong>Partner referral consent</strong><p>{FINANCE_CONSENT_PURPOSE} This consent is separate from consent to use Zinoo. Zinoo does not submit applications or confirm loan outcomes.</p>
          <label className="finance-checkbox"><input type="checkbox" checked={values.consentConfirmed} onChange={(e) => { set('consentConfirmed', e.target.checked); set('consentStatus', e.target.checked ? 'obtained' : 'not_obtained'); if (e.target.checked && !values.consentObtainedAt) set('consentObtainedAt', toLocalDateTimeInput()); }} /><span>I confirm the customer agreed to this partner referral purpose after receiving the notice above.</span></label>
          {values.consentConfirmed && <div className="finance-form-grid finance-consent-meta"><Field label="When consent was obtained" required error={errors.consentStatus}>{input('consentObtainedAt', { type: 'datetime-local', required: true })}</Field><p className="finance-notice-version">Notice record: {FINANCE_CONSENT_NOTICE_VERSION}</p></div>}
          {errors.consentStatus && <small className="finance-field-error">{errors.consentStatus}</small>}
        </div>
      </section>}
      {lead && <section className="finance-form-section"><h3>Customer details</h3><div className="finance-form-grid">
        <Field label="Full name" required error={errors.fullName}>{input('fullName', { maxLength: 120, required: true })}</Field>
        <Field label="Mobile number" required error={errors.mobile}>{input('mobile', { type: 'tel', maxLength: 16, required: true })}</Field>
        <Field label="Email address" error={errors.email} hint="Optional">{input('email', { type: 'email', maxLength: 160 })}</Field>
        <Field label="Preferred contact method" required>{select('preferredContactMethod', CONTACT_METHODS)}</Field>
        <Field label="Preferred contact time" hint="Optional">{input('preferredContactTime', { maxLength: 80 })}</Field>
        <Field label="Lead source" required>{select('leadSource', FINANCE_LEAD_SOURCES)}</Field>
      </div><p className="finance-form-intro">Consent history is managed from the lead detail screen. Editing contact information does not change the recorded consent.</p></section>}
      <section className="finance-form-section"><h3>Property requirements</h3><div className="finance-form-grid">
        <Field label="Property category" required error={errors.propertyCategory}>{select('propertyCategory', PROPERTY_CATEGORIES)}</Field>
        <Field label="Transaction type" required error={errors.transactionType}>{select('transactionType', TRANSACTION_TYPES)}</Field>
        <Field label="Property city" required error={errors.propertyCity}>{input('propertyCity', { maxLength: 100, required: true })}</Field>
        <Field label="Locality" hint="Optional">{input('propertyLocality', { maxLength: 120 })}</Field>
        <Field label="Approx. property value" error={errors.propertyValue} hint="Optional, in ₹">{input('propertyValue', { type: 'number', min: '0', step: '1000' })}</Field>
        <Field label="Property status" required error={errors.propertyStatus}>{select('propertyStatus', PROPERTY_STATUSES)}</Field>
        <Field label="Zinoo listing reference" hint="Optional; record a reference only">{input('propertyListingId', { maxLength: 100 })}</Field>
      </div></section>
      <section className="finance-form-section"><h3>Loan requirements</h3><div className="finance-form-grid">
        <Field label="Loan category" required error={errors.loanCategory}>{select('loanCategory', LOAN_CATEGORIES)}</Field>
        <Field label="Desired loan amount (₹)" required error={errors.desiredLoanAmount}>{input('desiredLoanAmount', { type: 'number', min: '1', step: '1000', required: true })}</Field>
        <Field label="Approx. available down payment (₹)" error={errors.downPayment} hint="Optional">{input('downPayment', { type: 'number', min: '0', step: '1000' })}</Field>
        <Field label="Employment category" required error={errors.employmentCategory}>{select('employmentCategory', EMPLOYMENT_CATEGORIES)}</Field>
        <Field label="Approx. monthly income range" hint="Optional; customer-provided">{input('incomeRange', { maxLength: 80, placeholder: 'For example, ₹50,000–₹75,000' })}</Field>
        <Field label="Preferred lender" hint="Optional">{input('preferredLender', { maxLength: 120 })}</Field>
        <Field label="Additional notes" hint="Optional; avoid identity or banking credentials"><textarea value={values.additionalNotes} onChange={(e) => set('additionalNotes', e.target.value)} rows="3" maxLength="1000" /></Field>
      </div></section>
      {duplicates.length > 0 && !allowDuplicate && <div className="finance-warning-box" role="status"><strong>Possible existing lead</strong><p>A lead already uses this mobile number:</p><ul>{duplicates.map((match) => <li key={match.id}>{match.fullName} · {match.status}</li>)}</ul><div className="finance-inline-actions"><button type="button" className="finance-button secondary" onClick={() => { setDuplicates([]); setSaving(false); }}>Review details</button><button type="button" className="finance-button" onClick={() => { setAllowDuplicate(true); setDuplicates([]); }}>Create separate enquiry</button></div></div>}
      {errorMessage && <div className="finance-error-banner" role="alert">{errorMessage}</div>}
      <footer className="finance-form-actions"><button type="button" className="finance-button secondary" onClick={onClose}>Cancel</button><button type="submit" className="finance-button" disabled={saving}>{saving ? 'Saving…' : lead ? 'Save changes' : 'Save lead'}</button></footer>
    </form>
  </FinanceModal>;
}

export function FinanceFollowUpForm({ leads, uid, leadId = '', onClose, onSaved }) {
  const [values, setValues] = useState({ leadId, followUpAt: toLocalDateTimeInput(new Date(Date.now() + 60 * 60000)), purpose: 'Initial contact', notes: '' });
  const [error, setError] = useState(''); const [saving, setSaving] = useState(false);
  const submit = async (event) => {
    event.preventDefault(); setError('');
    if (!values.leadId || !values.followUpAt) { setError('Choose a lead and date.'); return; }
    setSaving(true);
    try { await createFinanceFollowUp(uid, values); onSaved(); }
    catch (e) { setError(e?.message || 'We could not save this follow-up. Your entries are still here.'); }
    finally { setSaving(false); }
  };
  return <FinanceModal title="Schedule a follow-up" onClose={onClose}><form className="finance-form" onSubmit={submit}>
    <Field label="Related lead" required><select value={values.leadId} onChange={(e) => setValues({ ...values, leadId: e.target.value })} required><option value="">Select a lead</option>{leads.map((lead) => <option key={lead.id} value={lead.id}>{lead.fullName} · {lead.mobile}</option>)}</select></Field>
    <Field label="Follow-up date and time" required><input type="datetime-local" value={values.followUpAt} onChange={(e) => setValues({ ...values, followUpAt: e.target.value })} required /></Field>
    <Field label="Purpose" required><select value={values.purpose} onChange={(e) => setValues({ ...values, purpose: e.target.value })}>{['Initial contact', 'Understand requirements', 'Collect update', 'Document reminder', 'Partner status check', 'Other'].map((item) => <option key={item}>{item}</option>)}</select></Field>
    <Field label="Notes" hint="Optional"><textarea rows="3" maxLength="500" value={values.notes} onChange={(e) => setValues({ ...values, notes: e.target.value })} /></Field>
    {error && <div className="finance-error-banner" role="alert">{error}</div>}<footer className="finance-form-actions"><button type="button" className="finance-button secondary" onClick={onClose}>Cancel</button><button className="finance-button" disabled={saving}>{saving ? 'Saving…' : 'Schedule follow-up'}</button></footer>
  </form></FinanceModal>;
}

export function FinancePartnerForm({ uid, partner, onClose, onSaved }) {
  const [values, setValues] = useState(partner ? { ...partner, agreementValidTo: partner.agreementValidTo?.toDate ? toLocalDateInput(partner.agreementValidTo.toDate()) : partner.agreementValidTo || '' } : { name: '', partnerType: PARTNER_TYPES[0], loanCategories: [], contactName: '', contactEmail: '', contactPhone: '', onboardingStatus: 'Considering', agreementReference: '', agreementValidTo: '', notes: '' });
  const [error, setError] = useState(''); const [saving, setSaving] = useState(false);
  const set = (key, value) => setValues((current) => ({ ...current, [key]: value }));
  const submit = async (event) => { event.preventDefault(); setError(''); if (!values.name.trim()) { setError('Enter a partner name.'); return; } setSaving(true); try { await saveFinancePartner(uid, values, partner?.id); onSaved(); } catch (e) { setError(e?.message || 'We could not save this partner record.'); } finally { setSaving(false); } };
  return <FinanceModal title={partner ? 'Edit partner' : 'Add a partner'} onClose={onClose}><form className="finance-form" onSubmit={submit}>
    <p className="finance-form-intro">Record your own authorised loan distribution relationships. This does not represent a Zinoo partnership.</p>
    <Field label="Partner name" required><input value={values.name} maxLength="120" onChange={(e) => set('name', e.target.value)} required /></Field>
    <Field label="Partner type" required><select value={values.partnerType} onChange={(e) => set('partnerType', e.target.value)}>{PARTNER_TYPES.map((item) => <option key={item}>{item}</option>)}</select></Field>
    <fieldset className="finance-checklist"><legend>Authorised loan categories</legend>{LOAN_CATEGORIES.map((category) => <label key={category} className="finance-checkbox"><input type="checkbox" checked={values.loanCategories.includes(category)} onChange={(e) => set('loanCategories', e.target.checked ? [...values.loanCategories, category] : values.loanCategories.filter((item) => item !== category))} /><span>{category}</span></label>)}</fieldset>
    <div className="finance-form-grid"><Field label="Onboarding status"><select value={values.onboardingStatus} onChange={(e) => set('onboardingStatus', e.target.value)}>{PARTNER_STATUSES.map((item) => <option key={item}>{item}</option>)}</select></Field><Field label="Contact name" hint="Optional"><input value={values.contactName || ''} maxLength="120" onChange={(e) => set('contactName', e.target.value)} /></Field><Field label="Contact email" hint="Optional"><input type="email" value={values.contactEmail || ''} maxLength="160" onChange={(e) => set('contactEmail', e.target.value)} /></Field><Field label="Contact phone" hint="Optional"><input type="tel" value={values.contactPhone || ''} maxLength="30" onChange={(e) => set('contactPhone', e.target.value)} /></Field><Field label="Agreement reference" hint="Optional"><input value={values.agreementReference || ''} maxLength="150" onChange={(e) => set('agreementReference', e.target.value)} /></Field><Field label="Agreement valid to" hint="Optional"><input type="date" value={typeof values.agreementValidTo === 'string' ? values.agreementValidTo : ''} onChange={(e) => set('agreementValidTo', e.target.value)} /></Field></div>
    <Field label="Notes" hint="Do not enter credentials or confidential agreement text"><textarea rows="3" maxLength="800" value={values.notes || ''} onChange={(e) => set('notes', e.target.value)} /></Field>
    {error && <div className="finance-error-banner" role="alert">{error}</div>}<footer className="finance-form-actions"><button type="button" className="finance-button secondary" onClick={onClose}>Cancel</button><button className="finance-button" disabled={saving}>{saving ? 'Saving…' : 'Save partner'}</button></footer>
  </form></FinanceModal>;
}

export function FinanceTermsForm({ uid, partners, term, onClose, onSaved }) {
  const [values, setValues] = useState(term ? { ...term } : { partnerId: '', partnerName: '', loanCategory: 'Any', basis: 'percentage', ratePercent: '', fixedPayout: '', effectiveFrom: toLocalDateInput(), effectiveTo: '', agreementReference: '' });
  const [error, setError] = useState(''); const [saving, setSaving] = useState(false);
  const selectPartner = (id) => { const partner = partners.find((item) => item.id === id); setValues((current) => ({ ...current, partnerId: id, partnerName: partner?.name || '' })); };
  const submit = async (event) => { event.preventDefault(); setError(''); if (!values.partnerId) { setError('Choose a partner.'); return; } if (!String(values.agreementReference || '').trim()) { setError('Add the agreement or contractual source reference.'); return; } if (values.basis === 'percentage' && !(Number(values.ratePercent) > 0 && Number(values.ratePercent) <= 100)) { setError('Enter a percentage between 0 and 100.'); return; } if (values.basis === 'fixed' && !(Number(values.fixedPayout) > 0)) { setError('Enter a fixed payout above zero.'); return; } if (!values.effectiveFrom || (values.effectiveTo && values.effectiveTo < values.effectiveFrom)) { setError('Check the effective dates.'); return; } setSaving(true); try { await saveFinanceCommissionTerms(uid, values, term?.id); onSaved(); } catch (e) { setError(e?.message || 'We could not save these payout assumptions.'); } finally { setSaving(false); } };
  return <FinanceModal title={term ? 'Edit payout assumption' : 'Configure payout assumption'} onClose={onClose}><form className="finance-form" onSubmit={submit}>
    <div className="finance-warning-box"><strong>Estimate only</strong><p>Enter terms from your own effective partner agreement. No partner rate is prefilled, and an estimate is not earned or paid commission.</p></div>
    <Field label="Partner" required><select value={values.partnerId} onChange={(e) => selectPartner(e.target.value)} required><option value="">Select a partner</option>{partners.map((partner) => <option key={partner.id} value={partner.id}>{partner.name}</option>)}</select></Field>
    <Field label="Loan category" required><select value={values.loanCategory} onChange={(e) => setValues({ ...values, loanCategory: e.target.value })}><option>Any</option>{LOAN_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></Field>
    <Field label="Payout basis" required><select value={values.basis} onChange={(e) => setValues({ ...values, basis: e.target.value })}><option value="percentage">Percentage of confirmed disbursal</option><option value="fixed">Fixed amount per application</option></select></Field>
    {values.basis === 'percentage' ? <Field label="Rate (%)" required><input type="number" min="0.01" max="100" step="0.01" value={values.ratePercent} onChange={(e) => setValues({ ...values, ratePercent: e.target.value })} required /></Field> : <Field label="Fixed payout (₹)" required><input type="number" min="1" step="1" value={values.fixedPayout} onChange={(e) => setValues({ ...values, fixedPayout: e.target.value })} required /></Field>}
    <div className="finance-form-grid"><Field label="Effective from" required><input type="date" value={values.effectiveFrom} onChange={(e) => setValues({ ...values, effectiveFrom: e.target.value })} required /></Field><Field label="Effective to" hint="Optional"><input type="date" value={values.effectiveTo} onChange={(e) => setValues({ ...values, effectiveTo: e.target.value })} /></Field></div>
    <Field label="Contractual source reference" required hint="Agreement section or reference"><input value={values.agreementReference || ''} maxLength="150" onChange={(e) => setValues({ ...values, agreementReference: e.target.value })} required /></Field>
    {error && <div className="finance-error-banner" role="alert">{error}</div>}<footer className="finance-form-actions"><button type="button" className="finance-button secondary" onClick={onClose}>Cancel</button><button className="finance-button" disabled={saving}>{saving ? 'Saving…' : 'Save assumption'}</button></footer>
  </form></FinanceModal>;
}

export function FinanceApplicationForm({ uid, leads, partners, fixedLeadId = '', onClose, onSaved }) {
  const eligibleLeads = leads.filter((lead) => lead.consentStatus === 'obtained'
    && ['Qualified', 'Documents Pending', 'Referred to Partner', 'Application Submitted', 'Under Review', 'Approved', 'Disbursed'].includes(lead.status));
  const [values, setValues] = useState({ leadId: fixedLeadId, partnerId: '', partnerName: '', lenderName: '', loanCategory: 'Home Loan', requestedAmount: '', referralDate: toLocalDateInput(), partnerReference: '', commissionTermsReference: '', notes: '' });
  const [error, setError] = useState(''); const [saving, setSaving] = useState(false);
  const setPartner = (id) => { const partner = partners.find((item) => item.id === id); setValues((current) => ({ ...current, partnerId: id, partnerName: partner?.name || '' })); };
  const submit = async (event) => { event.preventDefault(); setError(''); if (!values.leadId || !values.partnerId || !(Number(values.requestedAmount) > 0) || !values.referralDate) { setError('Complete the required application details.'); return; } setSaving(true); try { await createFinanceApplication(uid, values); onSaved(); } catch (e) { setError(e?.message || 'We could not save the application.'); } finally { setSaving(false); } };
  return <FinanceModal title="Record partner referral" onClose={onClose}><form className="finance-form" onSubmit={submit}>
    <div className="finance-warning-box"><strong>Manual record</strong><p>This records your referral for tracking. It does not connect to a partner, submit an application, or show live lender status.</p></div>
    {!fixedLeadId && <Field label="Lead" required><select value={values.leadId} onChange={(e) => setValues({ ...values, leadId: e.target.value })} required><option value="">Select a consented lead</option>{eligibleLeads.map((lead) => <option key={lead.id} value={lead.id}>{lead.fullName} · {lead.mobile}</option>)}</select></Field>}
    {fixedLeadId && <p className="finance-form-intro">Lead: {leads.find((lead) => lead.id === fixedLeadId)?.fullName || 'Selected lead'}</p>}
    <Field label="Partner" required><select value={values.partnerId} onChange={(e) => setPartner(e.target.value)} required><option value="">Select a partner</option>{partners.map((partner) => <option key={partner.id} value={partner.id}>{partner.name} · {partner.onboardingStatus}</option>)}</select></Field>
    <Field label="Loan category" required><select value={values.loanCategory} onChange={(e) => setValues({ ...values, loanCategory: e.target.value })}>{LOAN_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></Field>
    <Field label="Requested amount (₹)" required><input type="number" min="1" step="1000" value={values.requestedAmount} onChange={(e) => setValues({ ...values, requestedAmount: e.target.value })} required /></Field>
    <Field label="Referral date" required><input type="date" value={values.referralDate} onChange={(e) => setValues({ ...values, referralDate: e.target.value })} required /></Field>
    <div className="finance-form-grid"><Field label="Lender name" hint="Optional"><input maxLength="120" value={values.lenderName} onChange={(e) => setValues({ ...values, lenderName: e.target.value })} /></Field><Field label="Partner reference number" hint="Optional"><input maxLength="120" value={values.partnerReference} onChange={(e) => setValues({ ...values, partnerReference: e.target.value })} /></Field></div>
    <Field label="Commission terms reference" hint="Optional"><input maxLength="150" value={values.commissionTermsReference} onChange={(e) => setValues({ ...values, commissionTermsReference: e.target.value })} /></Field>
    <Field label="Notes" hint="Do not upload or store identity / financial documents"><textarea rows="3" maxLength="800" value={values.notes} onChange={(e) => setValues({ ...values, notes: e.target.value })} /></Field>
    {error && <div className="finance-error-banner" role="alert">{error}</div>}<footer className="finance-form-actions"><button type="button" className="finance-button secondary" onClick={onClose}>Cancel</button><button className="finance-button" disabled={saving || !eligibleLeads.length || !partners.length}>{saving ? 'Saving…' : 'Save referral record'}</button></footer>
  </form></FinanceModal>;
}

export { Field as FinanceField };
