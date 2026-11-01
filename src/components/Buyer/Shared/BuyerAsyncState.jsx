import { AlertCircle, LoaderCircle } from 'lucide-react';
import './buyerAsyncState.css';

export default function BuyerAsyncState({
  type = 'empty',
  icon: Icon = AlertCircle,
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  compact = false
}) {
  const StateIcon = type === 'loading' ? LoaderCircle : Icon;

  return (
    <section
      className={`buyer-content-state buyer-content-state-${type}${compact ? ' is-compact' : ''}`}
      role={type === 'error' ? 'alert' : 'status'}
      aria-busy={type === 'loading' ? 'true' : undefined}
    >
      <span className="buyer-content-state-icon" aria-hidden="true">
        <StateIcon className={type === 'loading' ? 'is-spinning' : undefined} />
      </span>
      <h2>{title}</h2>
      {description && <p>{description}</p>}
      {(actionLabel || secondaryActionLabel) && (
        <div className="buyer-content-state-actions">
          {actionLabel && onAction && <button type="button" className="buyer-content-state-primary" onClick={onAction}>{actionLabel}</button>}
          {secondaryActionLabel && onSecondaryAction && <button type="button" className="buyer-content-state-secondary" onClick={onSecondaryAction}>{secondaryActionLabel}</button>}
        </div>
      )}
    </section>
  );
}
