import { useEffect, useState } from 'react';

function elapsedSinceAugust(now) {
  const start = new Date(2026, 7, 8);
  if (now < start) return [0, 0];
  let months = (now.getFullYear() - 2026) * 12 + now.getMonth() - 7;
  if (now.getDate() < 8) months -= 1;
  const anniversary = new Date(2026, 7 + months, 8);
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const anniversaryUtc = Date.UTC(anniversary.getFullYear(), anniversary.getMonth(), 8);
  return [months, Math.round((todayUtc - anniversaryUtc) / 86400000)];
}

export default function ElapsedCounter() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const [months, days] = elapsedSinceAugust(now);
  return <span className="elapsed-counter" aria-label={`${months} months, ${days} days since 8 August 2026`}>
    {months} month {days} day
  </span>;
}
