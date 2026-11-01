import { useState } from 'react';
import { BadgeCheck, Building2, MapPin } from 'lucide-react';
import { formatINR, getDisplayLocation } from '../buyerPresentation';
import { getProjectPublicPath } from '../../../utils/projectPublicUrl';
import { getPropertyDisplayModel } from '../../../utils/propertyDisplayModel';
import BuyerAsyncState from '../Shared/BuyerAsyncState';

function getProjectStartingPrice(project) {
  const amount = getPropertyDisplayModel(project).pricing.startingPrice;
  return amount > 0 ? formatINR(amount) : '';
}

function ProjectSuggestionThumb({ project }) {
  const [imageFailed, setImageFailed] = useState(false);
  const display = getPropertyDisplayModel(project);
  const image = display.media.heroImage || display.media.gallery?.[0]?.url;

  return (
    <span className="buyer-search-result-thumb" aria-hidden="true">
      {image && !imageFailed
        ? <img src={image} alt="" loading="lazy" decoding="async" onError={() => setImageFailed(true)} />
        : <Building2 size={19} />}
    </span>
  );
}

export default function BuyerSearchSuggestions({
  searchableProjects,
  placeSuggestions,
  placeSearchError,
  placeSearchLoading = false,
  searchQuery = '',
  onRetryPlaceSearch,
  onProjectSelect,
  onPlaceSelect
}) {
  return (
    <div className="buyer-map-search-results" role="region" aria-label="Search suggestions">
      {searchableProjects.map((project) => {
        const price = getProjectStartingPrice(project);
        return (
          <a className="buyer-project-search-result" key={`project-${project.id}`} href={getProjectPublicPath(project) || '#'} onClick={(event) => { event.preventDefault(); onProjectSelect(project); }}>
            <ProjectSuggestionThumb project={project} /><span><strong>{project.name}{project.showVerifiedNameBadge && <BadgeCheck className="property-name-verified-badge" aria-label="Verified property" />}</strong><small>{getDisplayLocation(project) || 'Zinoo active project'}</small>{price && <small className="buyer-search-result-price">{price}</small>}</span>
          </a>
        );
      })}
      {placeSuggestions.map((suggestion) => (
        <button key={suggestion.placePrediction.placeId} type="button" onClick={() => onPlaceSelect(suggestion)}>
          <MapPin size={18} /><span><strong>{suggestion.placePrediction.mainText?.toString() || suggestion.placePrediction.text.toString()}</strong><small>{suggestion.placePrediction.secondaryText?.toString() || 'Location'}</small></span>
        </button>
      ))}
      {placeSearchError && searchableProjects.length === 0 && placeSuggestions.length === 0 && (
        <BuyerAsyncState
          type="error"
          compact
          title="Location search couldn’t load"
          description={placeSearchError.includes('needs Places API') ? `${placeSearchError} You can still search by property name.` : placeSearchError}
          actionLabel={placeSearchError.includes('needs Places API') ? undefined : 'Try again'}
          onAction={onRetryPlaceSearch}
        />
      )}
      {placeSearchError && (searchableProjects.length > 0 || placeSuggestions.length > 0) && (
        <div className="buyer-search-inline-error" role="alert">
          <span>{placeSearchError}</span>
          {!placeSearchError.includes('needs Places API') && <button type="button" onClick={onRetryPlaceSearch}>Retry locations</button>}
        </div>
      )}
      {placeSearchLoading && searchableProjects.length === 0 && placeSuggestions.length === 0 && !placeSearchError && (
        <BuyerAsyncState type="loading" compact title="Searching properties and locations" description="This may take a moment." />
      )}
      {!placeSearchLoading && !placeSearchError && searchableProjects.length === 0 && placeSuggestions.length === 0 && (
        <BuyerAsyncState
          type="empty"
          icon={MapPin}
          compact
          title="No matches found"
          description={`We couldn’t find a property or location for “${searchQuery.trim()}”. Try a shorter name or a nearby locality.`}
        />
      )}
    </div>
  );
}
