export function getDailyLeadCalls(leads, month) {
  const [year, monthNumber] = month.split('-').map(Number);
  const days = Array.from({ length: new Date(year, monthNumber, 0).getDate() }, (_, index) => ({ day: index + 1, count: 0 }));
  const seen = new Set();
  for (const [index, lead] of leads.entries()) {
    for (const note of Array.isArray(lead.notes) ? lead.notes : []) {
      const raw = note.createdAt;
      const created = raw?.toDate ? raw.toDate() : new Date(raw?.seconds ? raw.seconds * 1000 : raw || NaN);
      const noteYear = Number.isNaN(created.getTime()) ? new Date().getFullYear() : Number(new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Asia/Kolkata' }).format(created));
      for (const match of String(note.text || '').matchAll(/(?<![\d-])(\d{1,2})-(\d{1,2})(?:-(\d{4}))?(?![\d-])/g)) {
        const day = Number(match[1]);
        if (Number(match[2]) !== monthNumber || Number(match[3] || noteYear) !== year || day < 1 || day > days.length) continue;
        const key = `${lead.id ?? index}:${day}`;
        if (!seen.has(key)) { seen.add(key); days[day - 1].count++; }
      }
    }
  }
  return days;
}
