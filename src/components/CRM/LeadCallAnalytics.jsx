import React, { useMemo, useState } from 'react';
import { getDailyLeadCalls } from '../../utils/leadCallAnalytics';
import './lead-call-analytics.css';

export default function LeadCallAnalytics({ leads = [] }) {
  const [month, setMonth] = useState(() => {
    const parts = new Intl.DateTimeFormat('en', { year: 'numeric', month: '2-digit', timeZone: 'Asia/Kolkata' }).formatToParts(new Date());
    return `${parts.find((part) => part.type === 'year').value}-${parts.find((part) => part.type === 'month').value}`;
  });
  const days = useMemo(() => getDailyLeadCalls(leads, month), [leads, month]);
  const total = days.reduce((sum, day) => sum + day.count, 0);
  const max = Math.max(1, ...days.map((day) => day.count));
  return <section className="admin-operation-card lead-call-analytics" aria-label="Daily lead call analytics">
    <div className="admin-operation-heading"><div><span>Lead CRM analytics</span><h2>Leads called by day</h2></div>
      <label>Month <input type="month" value={month} onChange={(event) => { if (/^\d{4}-\d{2}$/.test(event.target.value)) setMonth(event.target.value); }} /></label>
    </div>
    <p><strong>{total}</strong> lead contacts · <strong>{days.filter((day) => day.count).length}</strong> active days</p>
    <p className="lead-call-explanation">Based on dates in notes (07-10 = 7 October). Each lead counts once per day. Dates without a year use the note’s creation year, or the current year if unavailable.</p>
    {!total && <p>No dated CRM notes found for this month.</p>}
    <div className="lead-call-chart" tabIndex={0} role="region" aria-label="Daily lead counts, scroll horizontally for all dates">
      {days.map(({ day, count }) => <div className="lead-call-column" key={day} aria-label={`${day}-${month.slice(5)}: ${count} leads`}>
        <span>{count}</span><div className="lead-call-track"><div style={{ height: `${count / max * 100}%` }} /></div><small>{String(day).padStart(2, '0')}-{month.slice(5)}</small>
      </div>)}
    </div>
  </section>;
}
