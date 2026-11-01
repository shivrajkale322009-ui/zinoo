import { AlertCircle, Heart } from 'lucide-react';
import PropertyCard from '../../PropertyCard';
import { getPropertyDisplayModel } from '../../../utils/propertyDisplayModel';
import BuyerAsyncState from '../Shared/BuyerAsyncState';

export default function BuyerSavedScreen({
  projects,
  savedCount,
  unavailableCount = 0,
  loading = false,
  error = '',
  onRetry,
  onBrowse,
  onProjectSelect,
  onDeveloperSelect,
  authRequired = false,
  onLogin,
  onFavouriteToggle
}) {
  return (
    <main className="buyer-primary-screen buyer-saved-screen" aria-labelledby="buyer-saved-title">
      <div className="buyer-primary-screen-inner">
        <header className="buyer-primary-screen-heading">
          <div>
            <h1 id="buyer-saved-title">Saved properties</h1>
          </div>
          {!loading && savedCount > 0 && <strong className="buyer-saved-count">{savedCount}</strong>}
        </header>

        {loading && projects.length === 0 ? (
          <BuyerAsyncState type="loading" title="Loading your saved properties" description="Your shortlist will appear here shortly." />
        ) : error && projects.length === 0 ? (
          <BuyerAsyncState type="error" title="Saved properties couldn’t load" description={error} actionLabel="Try again" onAction={onRetry} />
        ) : projects.length === 0 ? (
          <BuyerAsyncState
            type="empty"
            icon={unavailableCount > 0 ? AlertCircle : Heart}
            title={unavailableCount > 0 ? 'Saved properties are no longer available' : 'Start your property shortlist'}
            description={unavailableCount > 0
              ? 'Those listings are no longer active. Explore current properties to find a new match.'
              : 'Tap the heart on any property to save it here and compare it later.'}
            actionLabel="Explore properties"
            onAction={onBrowse}
          />
        ) : (
          <>
            {error && <BuyerAsyncState type="error" compact title="Some listings may be out of date" description="Your saved properties are still shown, but the latest updates couldn’t be loaded." actionLabel="Retry" onAction={onRetry} />}
            {unavailableCount > 0 && (
              <div className="buyer-saved-unavailable" role="status">
                <AlertCircle aria-hidden="true" />
                <span>{unavailableCount === 1 ? 'One saved project is no longer available.' : `${unavailableCount} saved projects are no longer available.`}</span>
              </div>
            )}
            <section className="buyer-saved-grid" aria-label="Saved properties">
              {projects.map((project) => (
                <PropertyCard
                  key={project.id}
                  project={project}
                  variant="saved-featured"
                  display={getPropertyDisplayModel(project)}
                  onFavouriteToggle={onFavouriteToggle}
                  onViewDetails={onProjectSelect}
                  onDeveloperSelect={onDeveloperSelect}
                />
              ))}
            </section>
          </>
        )}
      </div>
      {authRequired && (
        <div className="buyer-auth-mask" role="region" aria-label="Login required to view saved properties">
          <button type="button" className="buyer-auth-mask-login" onClick={onLogin}>Log in</button>
        </div>
      )}
    </main>
  );
}
