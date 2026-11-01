const LEAD_ANALYTICS_METRICS = Object.freeze([
  'total_leads',
  'leads_with_notes',
  'leads_without_notes',
  'leads_with_keyword_in_notes',
  'leads_created_in_period',
  'leads_by_stage',
  'leads_by_source',
  'leads_by_assignee',
  'leads_by_preferred_location',
  'leads_by_property_interest',
  'leads_conversion_summary',
  'leads_follow_up_summary',
]);

const METRIC_SET = new Set(LEAD_ANALYTICS_METRICS);
const PAGE_SIZE = 500;
const SCAN_BUDGET_MS = 80_000;
const INDIA_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const NOTES_DEFINITION = 'A lead has notes when its notes array contains at least one object with non-whitespace text. Each lead is counted once, regardless of the number of notes.';
const LEAD_ANALYTICS_FIELDS = Object.freeze([
  'notes', 'createdAt', 'date', 'stage', 'source', 'assignedUserId',
  'assignedUserName', 'preferredLocations', 'project', 'projectId',
  'siteVisits', 'nextFollowUpAt',
]);

class LeadAnalyticsInputError extends Error {}

function normalizeLabel(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

function parseCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const midnightUtc = Date.UTC(year, month - 1, day);
  const check = new Date(midnightUtc);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return midnightUtc - INDIA_OFFSET_MS;
}

function indiaDateParts(date) {
  const shifted = new Date(date.getTime() + INDIA_OFFSET_MS);
  return [shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate()];
}

function formatCalendarDate([year, month, day]) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function dateAfterDays(dateParts, days) {
  const date = new Date(Date.UTC(dateParts[0], dateParts[1] - 1, dateParts[2] + days));
  return [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
}

function resolveDateRange(filters, now) {
  const hasExplicitDate = filters.startDate !== undefined || filters.endDate !== undefined;
  if (filters.period && hasExplicitDate) throw new LeadAnalyticsInputError('Choose a period or explicit dates, not both.');

  if (filters.period) {
    const [year, month, day] = indiaDateParts(now);
    if (filters.period === 'today') {
      return { startMs: parseCalendarDate(formatCalendarDate([year, month, day])), endMs: now.getTime() + 1, label: 'today (Asia/Kolkata)' };
    }
    if (filters.period === 'last_7_days') {
      const start = dateAfterDays([year, month, day], -6);
      return { startMs: parseCalendarDate(formatCalendarDate(start)), endMs: now.getTime() + 1, label: 'last 7 calendar days (Asia/Kolkata)' };
    }
    if (filters.period === 'this_month') {
      return { startMs: parseCalendarDate(formatCalendarDate([year, month, 1])), endMs: now.getTime() + 1, label: 'this month (Asia/Kolkata)' };
    }
    throw new LeadAnalyticsInputError('Unsupported period. Use today, last_7_days, or this_month.');
  }

  if (!hasExplicitDate) return null;
  const startMs = filters.startDate ? parseCalendarDate(filters.startDate) : Number.NEGATIVE_INFINITY;
  const endStartMs = filters.endDate ? parseCalendarDate(filters.endDate) : null;
  if (filters.startDate && startMs === null) throw new LeadAnalyticsInputError('startDate must be a real date in YYYY-MM-DD format.');
  if (filters.endDate && endStartMs === null) throw new LeadAnalyticsInputError('endDate must be a real date in YYYY-MM-DD format.');
  const endMs = endStartMs === null ? now.getTime() + 1 : endStartMs + 24 * 60 * 60 * 1000;
  if (startMs >= endMs) throw new LeadAnalyticsInputError('startDate must be on or before endDate.');
  return {
    startMs,
    endMs,
    label: `${filters.startDate || 'beginning'} through ${filters.endDate || 'now'} (Asia/Kolkata)`,
  };
}

function normalizeFilters(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new LeadAnalyticsInputError('Filters must be an object.');
  const allowed = new Set(['noteKeyword', 'startDate', 'endDate', 'period', 'stage', 'source', 'assignedTo', 'preferredLocation']);
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) throw new LeadAnalyticsInputError(`Unsupported lead filter: ${key}.`);
  }

  const filters = {};
  for (const key of ['noteKeyword', 'stage', 'source', 'assignedTo', 'preferredLocation']) {
    if (value[key] === undefined || value[key] === null) continue;
    const normalized = normalizeLabel(value[key]);
    if (!normalized || normalized.length > 120) throw new LeadAnalyticsInputError(`${key} must contain 1 to 120 characters.`);
    filters[key] = normalized;
  }
  for (const key of ['startDate', 'endDate']) {
    if (value[key] === undefined || value[key] === null || value[key] === '') continue;
    filters[key] = value[key];
  }
  if (value.period !== undefined && value.period !== null) filters.period = value.period;
  return filters;
}

function notesForLead(notes) {
  if (!Array.isArray(notes)) return [];
  return notes
    .filter((note) => note && typeof note === 'object' && typeof note.text === 'string')
    .map((note) => note.text.trim())
    .filter(Boolean);
}

function leadCreatedAtMs(data) {
  return dateValueMs(data?.createdAt ?? data?.date);
}

function dateValueMs(value) {
  if (value && typeof value.toDate === 'function') {
    const date = value.toDate();
    return date instanceof Date && Number.isFinite(date.getTime()) ? date.getTime() : null;
  }
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim()) {
    const normalized = value.trim();
    const calendarDate = parseCalendarDate(normalized);
    if (calendarDate !== null) return calendarDate;
    const localDateTime = normalized.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/);
    if (localDateTime) {
      const [, yearText, monthText, dayText, hourText, minuteText, secondText = '0', millisecondText = '0'] = localDateTime;
      const [year, month, day, hour, minute, second, millisecond] = [yearText, monthText, dayText, hourText, minuteText, secondText, millisecondText].map(Number);
      const utcWallTime = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
      const check = new Date(utcWallTime);
      if (check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day
        && hour < 24 && minute < 60 && second < 60) return utcWallTime - INDIA_OFFSET_MS;
      return null;
    }
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function matchesExact(value, expected) {
  return normalizeLabel(value).toLocaleLowerCase('en') === expected.toLocaleLowerCase('en');
}

function matchesBaseFilters(data, filters, dateRange) {
  if (filters.stage && !matchesExact(data.stage, filters.stage)) return false;
  if (filters.source && !matchesExact(data.source, filters.source)) return false;
  if (filters.assignedTo && ![data.assignedUserName, data.assignedUserId]
    .some((value) => matchesExact(value, filters.assignedTo))) return false;
  if (filters.preferredLocation) {
    const locations = Array.isArray(data.preferredLocations) ? data.preferredLocations : [];
    if (!locations.some((value) => matchesExact(value, filters.preferredLocation))) return false;
  }
  if (dateRange) {
    const createdAt = leadCreatedAtMs(data);
    if (createdAt === null || createdAt < dateRange.startMs || createdAt >= dateRange.endMs) return false;
  }
  return true;
}

function matchingNote(leadNotes, keyword) {
  if (!keyword) return leadNotes.length > 0;
  const normalizedKeyword = keyword.toLocaleLowerCase('en');
  return leadNotes.some((note) => note.toLocaleLowerCase('en').includes(normalizedKeyword));
}

function groupValues(metric, data) {
  const one = (value) => normalizeLabel(value) || 'No value recorded';
  if (metric === 'leads_by_stage') return [one(data.stage)];
  if (metric === 'leads_by_source') return [one(data.source)];
  if (metric === 'leads_by_assignee') return [one(data.assignedUserName || data.assignedUserId || 'Unassigned')];
  if (metric === 'leads_by_preferred_location') {
    const locations = Array.isArray(data.preferredLocations) ? data.preferredLocations.map(one).filter((item) => item !== 'No value recorded') : [];
    return [...new Set(locations.length ? locations : ['No value recorded'])];
  }
  if (metric === 'leads_by_property_interest') return [one(data.project || data.projectId)];
  return [];
}

function conversionSummary(leads) {
  let contacted = 0;
  let visited = 0;
  let closedWon = 0;
  let closedLost = 0;
  for (const data of leads) {
    const stage = normalizeLabel(data.stage) || 'New';
    if (stage !== 'New') contacted += 1;
    if ((Array.isArray(data.siteVisits) && data.siteVisits.length > 0)
      || ['Visit Scheduled', 'Visit Completed', 'Interested', 'Negotiation', 'Closed Won'].includes(stage)) visited += 1;
    if (stage === 'Closed Won') closedWon += 1;
    if (stage === 'Closed Lost') closedLost += 1;
  }
  const rate = (numerator, denominator) => denominator ? Math.round((numerator / denominator) * 100) : 0;
  return {
    breakdown: [
      { label: 'Contacted leads', count: contacted },
      { label: 'Leads with a site visit or visit stage', count: visited },
      { label: 'Closed won', count: closedWon },
      { label: 'Closed lost', count: closedLost },
    ],
    conversionRates: {
      leadToVisitPercent: rate(visited, leads.length),
      visitToDealPercent: rate(closedWon, visited),
      leadToDealPercent: rate(closedWon, leads.length),
    },
  };
}

function followUpSummary(leads, now) {
  let scheduled = 0;
  let dueToday = 0;
  let overdue = 0;
  let upcoming = 0;
  const today = indiaDateParts(now).join('-');
  for (const data of leads) {
    const followUpAt = dateValueMs(data.nextFollowUpAt);
    if (followUpAt === null) continue;
    scheduled += 1;
    const followUpDay = indiaDateParts(new Date(followUpAt)).join('-');
    const stage = normalizeLabel(data.stage) || 'New';
    if (followUpDay === today) dueToday += 1;
    else if (followUpAt < now.getTime() && stage !== 'Closed Won' && stage !== 'Closed Lost') overdue += 1;
    else if (followUpAt > now.getTime()) upcoming += 1;
  }
  return [
    { label: 'Leads with a scheduled follow-up', count: scheduled },
    { label: 'Follow-ups due today', count: dueToday },
    { label: 'Overdue follow-ups', count: overdue },
    { label: 'Upcoming follow-ups', count: upcoming },
  ];
}

function buildAppliedFilters(filters, dateRange) {
  const labels = [];
  if (filters.stage) labels.push(`stage=${filters.stage}`);
  if (filters.source) labels.push(`source=${filters.source}`);
  if (filters.assignedTo) labels.push(`assignedTo=${filters.assignedTo}`);
  if (filters.preferredLocation) labels.push(`preferredLocation=${filters.preferredLocation}`);
  if (filters.noteKeyword) labels.push(`noteKeyword=${filters.noteKeyword}`);
  if (dateRange) labels.push(`created=${dateRange.label}`);
  return labels;
}

function responseBase(metric, filters, dateRange) {
  return {
    metric,
    count: null,
    totalLeads: null,
    percentage: null,
    breakdown: [],
    conversionRates: null,
    appliedFilters: buildAppliedFilters(filters, dateRange),
    complete: false,
    scanned: 0,
    notesDefinition: NOTES_DEFINITION,
    message: null,
  };
}

function incompleteResult(metric, filters, dateRange, scanned, message) {
  return {
    ...responseBase(metric, filters, dateRange),
    scanned,
    message,
  };
}

function roundPercentage(count, total) {
  return total === 0 ? 0 : Math.round((count / total) * 1000) / 10;
}

/**
 * Computes allowlisted CRM analytics on the trusted server. Note metrics and
 * filtered/grouped metrics page through the complete leads collection because
 * Firestore cannot filter arbitrary text inside an embedded notes array.
 */
async function getLeadAnalytics({ collectionRef, metric, filters: rawFilters = {}, now = new Date(), pageSize = PAGE_SIZE }) {
  let filters;
  let dateRange;
  try {
    if (!METRIC_SET.has(metric)) throw new LeadAnalyticsInputError('Unsupported lead analytics metric.');
    filters = normalizeFilters(rawFilters);
    dateRange = resolveDateRange(filters, now);
    if ((metric === 'leads_with_keyword_in_notes' || filters.noteKeyword) && !filters.noteKeyword) {
      throw new LeadAnalyticsInputError('Provide noteKeyword when searching for matching CRM notes.');
    }
    if (filters.noteKeyword && !['leads_with_notes', 'leads_with_keyword_in_notes'].includes(metric)) {
      throw new LeadAnalyticsInputError('noteKeyword can only be used with lead note metrics.');
    }
    if (metric === 'leads_created_in_period' && !dateRange) {
      throw new LeadAnalyticsInputError('Provide a period or startDate/endDate for lead creation counts.');
    }
    if (metric === 'leads_without_notes' && filters.noteKeyword) {
      throw new LeadAnalyticsInputError('noteKeyword cannot be combined with leads_without_notes.');
    }
    if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 1000) {
      throw new LeadAnalyticsInputError('The analytics page size is invalid.');
    }
  } catch (error) {
    const message = error instanceof LeadAnalyticsInputError ? error.message : 'The analytics request is invalid.';
    return incompleteResult(metric, filters || {}, dateRange || null, 0, message);
  }

  const result = responseBase(metric, filters, dateRange);
  if (metric === 'total_leads' && Object.keys(filters).length === 0) {
    try {
      const total = (await collectionRef.count().get()).data().count;
      return { ...result, count: total, totalLeads: total, percentage: null, complete: true };
    } catch (error) {
      return incompleteResult(metric, filters, dateRange, 0, `Firestore could not return the total lead count (${error?.code || 'query error'}).`);
    }
  }

  let scanned = 0;
  let totalLeads = 0;
  let count = 0;
  const breakdown = new Map();
  const matchingLeads = [];
  const scanStartedAt = Date.now();
  let cursor = null;
  let expectedTotal;

  try {
    expectedTotal = (await collectionRef.count().get()).data().count;
    while (true) {
      if (Date.now() - scanStartedAt > SCAN_BUDGET_MS) {
        const timeoutError = new Error('Scan time limit reached.');
        timeoutError.code = 'scan-timeout';
        throw timeoutError;
      }
      let query = collectionRef.select(...LEAD_ANALYTICS_FIELDS).orderBy('__name__').limit(pageSize);
      if (cursor) query = query.startAfter(cursor);
      const page = await query.get();
      for (const document of page.docs) {
        scanned += 1;
        const data = document.data() || {};
        if (!matchesBaseFilters(data, filters, dateRange)) continue;
        totalLeads += 1;

        if (metric === 'leads_with_notes' || metric === 'leads_without_notes' || metric === 'leads_with_keyword_in_notes') {
          const hasMatchingNote = matchingNote(notesForLead(data.notes), filters.noteKeyword || '');
          if (metric === 'leads_without_notes' ? !hasMatchingNote : hasMatchingNote) count += 1;
        } else if (metric === 'leads_created_in_period' || metric === 'total_leads') {
          count += 1;
        } else if (metric === 'leads_conversion_summary' || metric === 'leads_follow_up_summary') {
          matchingLeads.push(data);
        } else {
          for (const label of groupValues(metric, data)) breakdown.set(label, (breakdown.get(label) || 0) + 1);
        }
      }

      if (page.size < pageSize) break;
      cursor = page.docs[page.docs.length - 1];
      if (!cursor) throw new Error('Firestore returned a full page without a cursor.');
    }

    if (Date.now() - scanStartedAt > SCAN_BUDGET_MS) {
      const timeoutError = new Error('Scan time limit reached.');
      timeoutError.code = 'scan-timeout';
      throw timeoutError;
    }
    const finalTotal = (await collectionRef.count().get()).data().count;
    if (scanned !== expectedTotal || finalTotal !== expectedTotal) {
      return incompleteResult(metric, filters, dateRange, scanned, 'The lead collection changed during the scan. Run the query again for a stable complete result; no partial count is being returned.');
    }
  } catch (error) {
    const code = typeof error?.code === 'string' || typeof error?.code === 'number' ? error.code : 'query error';
    const message = code === 'scan-timeout'
      ? 'The lead scan exceeded the safe request time; no partial count is being returned.'
      : `Firestore could not finish the paginated lead scan (${code}); no partial count is being returned.`;
    return incompleteResult(metric, filters, dateRange, scanned, message);
  }

  const isNoteMetric = ['leads_with_notes', 'leads_without_notes', 'leads_with_keyword_in_notes'].includes(metric);
  const percentage = isNoteMetric ? roundPercentage(count, totalLeads) : null;
  let conversionRates = null;
  if (metric === 'leads_conversion_summary') {
    const summary = conversionSummary(matchingLeads);
    for (const { label, count: value } of summary.breakdown) breakdown.set(label, value);
    conversionRates = summary.conversionRates;
  }
  if (metric === 'leads_follow_up_summary') {
    for (const { label, count: value } of followUpSummary(matchingLeads, now)) breakdown.set(label, value);
  }
  const scalarMetric = ['total_leads', 'leads_with_notes', 'leads_without_notes', 'leads_with_keyword_in_notes', 'leads_created_in_period'].includes(metric);
  return {
    ...result,
    count: scalarMetric ? count : null,
    totalLeads,
    percentage,
    conversionRates,
    breakdown: [...breakdown.entries()]
      .map(([label, value]) => ({ label, count: value }))
      .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label)),
    complete: true,
    scanned,
  };
}

module.exports = {
  LEAD_ANALYTICS_METRICS,
  NOTES_DEFINITION,
  getLeadAnalytics,
  leadCreatedAtMs,
  notesForLead,
  parseCalendarDate,
};
