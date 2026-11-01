import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';

const buyerPerksImage = <img className="cashback-perks-image" src="/zinoo-buyer-perks-eight-gifts.png" alt="Zinoo buyer perks: jute bag, wooden photo frame, steel water bottle, coffee mug, leather keychain, fridge magnet, notebook and pen, and plantable seed kit." width={1536} height={1024} />;

export default function CashbackBadge({ amount, label, color }) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  useEffect(() => {
    if (!detailsOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setDetailsOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [detailsOpen]);

  if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) return null;
  const formattedAmount = new Intl.NumberFormat('en-IN').format(amount);

  const detailsDialog = detailsOpen && createPortal(
    <div className="cashback-details-overlay" onClick={() => setDetailsOpen(false)}>
      <section className="cashback-details-dialog" role="dialog" aria-modal="true" aria-label="Cashback Details" onClick={(event) => event.stopPropagation()}>
        {buyerPerksImage}
        <strong>Cashback Details</strong>
        <p>Get ₹{formattedAmount} cashback after successful booking through Zinoo. Terms and conditions apply. Contact us for full details.</p>
        <button type="button" onClick={() => setDetailsOpen(false)}>Got it</button>
      </section>
    </div>,
    document.body
  );

  return (
    <div className="cashback-badge cashback-badge-with-info" style={color ? { '--cashback-badge-color': color } : undefined}>
      <div className="cashback-badge-copy">
        <strong>₹{formattedAmount}</strong>
        <div className="cashback-badge-label"><span>Cashback</span>
          <button type="button" className="cashback-info-trigger" aria-label="Cashback details" aria-expanded={detailsOpen} onClick={() => setDetailsOpen((open) => !open)}>
            <Info size={12} aria-hidden="true" />
          </button>
        </div>
      </div>
      {detailsDialog}
    </div>
  );
}
