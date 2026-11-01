import { Calculator, ChevronRight, Clock3, Compass, Gift, ArrowRight, Search, TrendingUp } from 'lucide-react';
import { useRef, useState, useEffect } from 'react';
import PropertyCard from '../../PropertyCard';
import FeedBannerCarousel from '../../FeedBannerCarousel';
import { getPropertyDisplayModel } from '../../../utils/propertyDisplayModel';
import { formatINR } from '../buyerPresentation';
import BuyerFilters from './BuyerFilters';
import TopDevelopersSection from './TopDevelopersSection';
import BuyerAsyncState from '../Shared/BuyerAsyncState';

export default function BuyerHomePanel({
  filtersOpen,
  activeFilterCount,
  filteredProjects,
  mapFilters,
  selectedPropertyType,
  landZoneOptions,
  naStatusOptions,
  homeSearchQuery,
  searchableProjects,
  savedProjectIds,
  markerRecommendations = [],
  trendingProjects = [],
  onToggleFilters,
  onCloseFilters,
  onBudgetChange,
  onLandZoneToggle,
  onNaStatusToggle,
  onBestForToggle,
  onInstallmentToggle,
  onTransactionTypeChange,
  onToggleTransactionType,
  onSelectAll,
  onSelectFlats,
  onSelectPlots,
  onResetFilters,
  onProjectSelect,
  onDeveloperSelect,
  onFavouriteToggle,
  onShare,
  onOpenCashback,
  onOpenLoanCalculator,
  onViewAllProjects,
  showBannerAfterFilters = false,
  projectsLoading = false,
  projectsError = '',
  onRetryProjects,
  onClearSearch
}) {
  const recommendationsRailRef = useRef(null);
  const trendingRailRef = useRef(null);
  const [activeIndicator, setActiveIndicator] = useState(0);
  const [trendingIndicator, setTrendingIndicator] = useState(0);

  useEffect(() => {
    const rail = recommendationsRailRef.current;
    if (!rail || markerRecommendations.length <= 1) return;

    const handleScroll = () => {
      const scrollLeft = rail.scrollLeft;
      const cardWidth = rail.firstElementChild?.offsetWidth || 310;
      const gap = 14;
      const index = Math.round(scrollLeft / (cardWidth + gap));
      setActiveIndicator(Math.min(index, markerRecommendations.length - 1));
    };

    rail.addEventListener('scroll', handleScroll, { passive: true });
    return () => rail.removeEventListener('scroll', handleScroll);
  }, [markerRecommendations.length]);

  useEffect(() => {
    const rail = trendingRailRef.current;
    if (!rail || trendingProjects.length <= 1) return;

    const handleScroll = () => {
      const scrollLeft = rail.scrollLeft;
      const cardWidth = rail.firstElementChild?.offsetWidth || 310;
      const gap = 14;
      const index = Math.round(scrollLeft / (cardWidth + gap));
      setTrendingIndicator(Math.min(index, trendingProjects.length - 1));
    };

    rail.addEventListener('scroll', handleScroll, { passive: true });
    return () => rail.removeEventListener('scroll', handleScroll);
  }, [trendingProjects.length]);

  const scrollToIndicator = (index) => {
    const rail = recommendationsRailRef.current;
    if (!rail) return;
    const cardWidth = rail.firstElementChild?.offsetWidth || 310;
    const gap = 14;
    rail.scrollTo({ left: index * (cardWidth + gap), behavior: 'smooth' });
  };

  const scrollToTrendingIndicator = (index) => {
    const rail = trendingRailRef.current;
    if (!rail) return;
    const cardWidth = rail.firstElementChild?.offsetWidth || 310;
    const gap = 14;
    rail.scrollTo({ left: index * (cardWidth + gap), behavior: 'smooth' });
  };
  return (
    <div className="buyer-side-panel-content">
      <BuyerFilters
        filtersOpen={filtersOpen}
        activeFilterCount={activeFilterCount}
        filteredProjectCount={filteredProjects.length}
        selectedPropertyType={selectedPropertyType}
        mapFilters={mapFilters}
        landZoneOptions={landZoneOptions}
        naStatusOptions={naStatusOptions}
        onToggleFilters={onToggleFilters}
        onCloseFilters={onCloseFilters}
        onBudgetChange={onBudgetChange}
        onLandZoneToggle={onLandZoneToggle}
        onNaStatusToggle={onNaStatusToggle}
        onBestForToggle={onBestForToggle}
        onInstallmentToggle={onInstallmentToggle}
        onTransactionTypeChange={onTransactionTypeChange}
        onToggleTransactionType={onToggleTransactionType}
        onSelectAll={onSelectAll}
        onSelectFlats={onSelectFlats}
        onSelectPlots={onSelectPlots}
        onResetFilters={onResetFilters}
      />

      {showBannerAfterFilters && <FeedBannerCarousel />}

      {homeSearchQuery && (
        <div className="buyer-panel-section">
          <div className="buyer-panel-section-head buyer-project-section-head">
            <h4>Search Results</h4>
            <span>{searchableProjects.length}</span>
          </div>
          {projectsLoading && searchableProjects.length === 0 ? (
            <BuyerAsyncState type="loading" compact title="Searching properties" description="Your results will appear here shortly." />
          ) : projectsError && searchableProjects.length === 0 ? (
            <BuyerAsyncState type="error" compact title="Search results couldn’t load" description={projectsError} actionLabel="Retry" onAction={onRetryProjects} />
          ) : searchableProjects.length === 0 ? (
            <BuyerAsyncState
              type="empty"
              icon={Search}
              compact
              title="No matching properties"
              description={`We couldn’t find a property matching “${homeSearchQuery.trim()}”. Try another name or locality.`}
              actionLabel="Clear search"
              onAction={onClearSearch}
            />
          ) : (
            <>
              {projectsError && <BuyerAsyncState type="error" compact title="Some listings may be out of date" description={projectsError} actionLabel="Retry" onAction={onRetryProjects} />}
              <div className="buyer-search-results property-preview-results">
                {searchableProjects.map((project) => (
                  <PropertyCard key={project.id} project={project} display={getPropertyDisplayModel(project)} onViewDetails={onProjectSelect} onDeveloperSelect={onDeveloperSelect} />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      <div className="buyer-panel-section buyer-featured-projects-section">
        {markerRecommendations.length > 0 && <section className="buyer-home-recommendations" aria-labelledby="buyer-home-recommendations-title">
          <div className="buyer-panel-section-head buyer-project-section-head">
            <h4 id="buyer-home-recommendations-title">Top Recommendations</h4>
          </div>
          <div
            ref={recommendationsRailRef}
            className="buyer-home-recommendations-rail"
            role="region"
            aria-label="Top recommendations from recently viewed projects"
            tabIndex={0}
          >
            {markerRecommendations.map((project) => <PropertyCard
              key={project.id}
              variant="home-featured"
              project={project}
              display={getPropertyDisplayModel(project)}
              formatPrice={formatINR}
              isFavourite={savedProjectIds.has(project.id)}
              onFavouriteToggle={onFavouriteToggle}
              onShare={onShare}
              onViewDetails={onProjectSelect}
              onDeveloperSelect={onDeveloperSelect}
            />)}
          </div>
          {markerRecommendations.length > 1 && (
            <div className="buyer-home-recommendations-scroll-indicators" aria-label="Scroll indicators">
              {markerRecommendations.map((_, index) => (
                <button
                  key={index}
                  type="button"
                  className={index === activeIndicator ? 'active' : ''}
                  aria-label={`Go to recommendation ${index + 1}`}
                  aria-current={index === activeIndicator ? 'true' : undefined}
                  onClick={() => scrollToIndicator(index)}
                />
              ))}
            </div>
          )}
        </section>}
        {trendingProjects.length > 0 && <section className="buyer-home-trending" aria-labelledby="buyer-home-trending-title">
          <div className="buyer-panel-section-head buyer-project-section-head">
            <h4 id="buyer-home-trending-title"><TrendingUp size={18} /> Trending Now</h4>
          </div>
          <div
            ref={trendingRailRef}
            className="buyer-home-trending-rail"
            role="region"
            aria-label="Trending properties"
            tabIndex={0}
          >
            {trendingProjects.map((project) => <PropertyCard
              key={project.id}
              variant="home-featured"
              project={project}
              display={getPropertyDisplayModel(project)}
              formatPrice={formatINR}
              isFavourite={savedProjectIds.has(project.id)}
              onFavouriteToggle={onFavouriteToggle}
              onShare={onShare}
              onViewDetails={onProjectSelect}
              onDeveloperSelect={onDeveloperSelect}
            />)}
          </div>
          {trendingProjects.length > 1 && (
            <div className="buyer-home-trending-scroll-indicators" aria-label="Scroll indicators">
              {trendingProjects.map((_, index) => (
                <button
                  key={index}
                  type="button"
                  className={index === trendingIndicator ? 'active' : ''}
                  aria-label={`Go to trending property ${index + 1}`}
                  aria-current={index === trendingIndicator ? 'true' : undefined}
                  onClick={() => scrollToTrendingIndicator(index)}
                />
              ))}
            </div>
          )}
        </section>}
        {projectsLoading && filteredProjects.length === 0 ? (
          <BuyerAsyncState type="loading" title="Loading properties" description="We’re getting the latest listings ready for you." />
        ) : projectsError && filteredProjects.length === 0 ? (
          <BuyerAsyncState type="error" title="Properties couldn’t load" description={projectsError} actionLabel="Try again" onAction={onRetryProjects} />
        ) : filteredProjects.length === 0 ? (
          activeFilterCount > 0 ? (
            <BuyerAsyncState
              type="empty"
              icon={Compass}
              title="No properties match these filters"
              description="Remove a filter or reset them to see more available properties."
              actionLabel="Reset filters"
              onAction={onResetFilters}
            />
          ) : (
            <BuyerAsyncState
              type="empty"
              icon={Compass}
              title="No live properties right now"
              description="Refresh the listings or check back soon for new properties."
              actionLabel="Refresh listings"
              onAction={onRetryProjects}
            />
          )
        ) : (
          <>
            {projectsError && <BuyerAsyncState type="error" compact title="Some listings may be missing" description="The latest updates couldn’t be loaded." actionLabel="Retry" onAction={onRetryProjects} />}
            <div className="feed-listings-grid buyer-panel-list">
              {filteredProjects.slice(0, 3).map((project) => {
                const display = getPropertyDisplayModel(project);

                return (
                  <PropertyCard
                    key={project.id}
                    variant="home-featured"
                    project={project}
                    display={display}
                    formatPrice={formatINR}
                    isFavourite={savedProjectIds.has(project.id)}
                    onFavouriteToggle={onFavouriteToggle}
                    onShare={onShare}
                    onViewDetails={onProjectSelect}
                    onDeveloperSelect={onDeveloperSelect}
                  />
                );
              })}
            </div>
            {filteredProjects.length > 3 && (
              <button
                type="button"
                className="buyer-view-all-projects-btn"
                onClick={onViewAllProjects}
                aria-label={`View all ${filteredProjects.length} projects`}
              >
                View all {filteredProjects.length} projects <ArrowRight size={16} aria-hidden="true" />
              </button>
            )}
          </>
        )}
        <section className="buyer-home-promotions" aria-label="More ways to plan your purchase">
          <button type="button" className="buyer-home-cashback-banner" onClick={onViewAllProjects} aria-label="Explore plots">
            <img src="/home-cashback-banner.png" alt="Cashback on Your Plot — Book through Zinoo and get rewarded. Explore Plots" width="2225" height="707" />
          </button>
          <button type="button" className="buyer-home-upcoming-horizontal-banner buyer-home-loan-banner" onClick={onOpenLoanCalculator} aria-labelledby="loan-banner-title">
            <img src="/loan-banner.png" alt="" width="2172" height="724" />
            <div className="buyer-home-upcoming-horizontal-copy">
              <span className="buyer-home-upcoming-badge buyer-home-loan-badge"><Calculator size={12} aria-hidden="true" /> Loan calculator</span>
              <h3 id="loan-banner-title">Estimate your plot loan</h3>
              <p>Calculate your monthly EMI in seconds</p>
              <strong>Open calculator <ChevronRight size={14} aria-hidden="true" /></strong>
            </div>
          </button>
          <aside className="buyer-home-upcoming-horizontal-banner" aria-labelledby="upcoming-banner-title">
            <img src="/home-construction-upcoming-horizontal.png" alt="" width="2172" height="724" />
            <div className="buyer-home-upcoming-horizontal-copy">
              <span className="buyer-home-upcoming-badge"><Clock3 size={12} aria-hidden="true" /> Upcoming</span>
              <h3 id="upcoming-banner-title">Build your dream home</h3>
              <p>Find contractors &amp; home builders</p>
            </div>
          </aside>
        </section>
      </div>
      <TopDevelopersSection onViewDeveloper={(developer) => onDeveloperSelect?.({ sellerId: developer.sellerId, developerName: developer.sellerName })} />
      <aside className="buyer-cashback-promo" aria-label="Cashback offer">
        <Gift />
        <div><small>Earn While You Buy</small><strong>Get 1% Cashback</strong><span>On every verified booking</span></div>
        <button type="button" onClick={onOpenCashback}>Know More <ChevronRight /></button>
      </aside>
    </div>
  );
}

