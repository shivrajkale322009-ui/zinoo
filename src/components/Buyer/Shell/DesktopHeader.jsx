import { useState, useEffect } from 'react';
import {
  BadgeIndianRupee,
  Building2,
  ChevronDown,
  KeyRound,
  MapPin,
  UserRound
} from 'lucide-react';
import NotificationCenter from '../../NotificationCenter';
import ProfileDropdown from '../../ProfileDropdown';
import BuyerSearchHeader from '../Search/BuyerSearchHeader';
import { LAND_ZONE_OPTIONS } from '../../../utils/projectLand';

/**
 * Shared Zinoo buyer header used by every primary destination.
 * Search, notification, and profile behavior remain owned by their existing components.
 */
export default function DesktopHeader({
  homeSearchQuery,
  voiceSearchActive,
  searchableProjects,
  placeSuggestions,
  placeSearchError,
  placeSearchLoading,
  onRetryPlaceSearch,
  onQueryChange,
  onSearchKeyDown,
  onActivateMap,
  onClearSearch,
  onStartVoiceSearch,
  onProjectSelect,
  onPlaceSelect,
  showFilters = false,
  filtersOpen = false,
  activeFilterCount = 0,
  onToggleFilters,
  mapFilters,
  onMapFiltersChange,
  selectedPropertyType = 'plots',
  onSelectAll,
  onSelectFlats,
  onSelectPlots,
  notifications,
  user,
  isAdmin,
  onThemeToggle,
  isDarkMode,
  permissions,
  currentView,
  onViewChange,
  onCustomerSupport,
  onBackToAdmin,
  selectedSeller,
  onAccountDeleted,
  onRequireAuth,
  showSearch = true
}) {
  const [desktopPanel, setDesktopPanel] = useState(null);
  const budgetMin = Number(mapFilters?.budgetMin ?? 400000);
  const budgetMax = Number(mapFilters?.budgetMax ?? 5000000);
  const selectedZones = Array.isArray(mapFilters?.landZones) ? mapFilters.landZones : [];
  const zoneOptions = LAND_ZONE_OPTIONS;
  const updateFilters = (changes) => onMapFiltersChange?.({ ...mapFilters, ...changes });
  const money = (amount) => `₹${Math.round(amount / 100000)}L`;
  const choosePanel = (panel) => setDesktopPanel((current) => current === panel ? null : panel);

  useEffect(() => {
    if (!desktopPanel) return;
    const handleClickOutside = (e) => {
      if (!e.target.closest('.buyer-desktop-filter-toolbar')) {
        setDesktopPanel(null);
      }
    };
    window.addEventListener('pointerdown', handleClickOutside);
    return () => window.removeEventListener('pointerdown', handleClickOutside);
  }, [desktopPanel]);

  return (
    <header className="buyer-workspace-header desktop-header buyer-unified-search-header">
      {showSearch && <BuyerSearchHeader
        homeSearchQuery={homeSearchQuery}
        voiceSearchActive={voiceSearchActive}
        searchableProjects={searchableProjects}
        placeSuggestions={placeSuggestions}
        placeSearchError={placeSearchError}
        placeSearchLoading={placeSearchLoading}
        onRetryPlaceSearch={onRetryPlaceSearch}
        onQueryChange={onQueryChange}
        onSearchKeyDown={onSearchKeyDown}
        onActivateMap={onActivateMap}
        onClearSearch={onClearSearch}
        onStartVoiceSearch={onStartVoiceSearch}
        onProjectSelect={onProjectSelect}
        onPlaceSelect={onPlaceSelect}
        showSearchOverlays
      />}
      {showFilters && <nav className="buyer-desktop-filter-toolbar" aria-label="Property filters">
        <div className="buyer-desktop-filter-control">
          <button type="button" className={`buyer-desktop-filter-chip property-type ${desktopPanel === 'property-type' || selectedPropertyType !== 'plots' ? 'active' : ''}`} onClick={() => choosePanel('property-type')} aria-haspopup="listbox" aria-expanded={desktopPanel === 'property-type'}><Building2 size={16} /><span>{selectedPropertyType === 'flats' ? 'Flats' : selectedPropertyType === 'all' ? 'Show all' : 'Property type'}</span><ChevronDown size={14} className="buyer-desktop-filter-chevron" /></button>
          {desktopPanel === 'property-type' && <div className="buyer-desktop-property-type-panel" role="listbox" aria-label="Property type">
            <button type="button" role="option" aria-selected={selectedPropertyType === 'all'} className={selectedPropertyType === 'all' ? 'active' : ''} onClick={() => { setDesktopPanel(null); onSelectAll?.(); }}><span className="buyer-property-type-radio" aria-hidden="true"><i /></span>Show all</button>
            <button type="button" role="option" aria-selected={selectedPropertyType === 'plots'} className={selectedPropertyType === 'plots' ? 'active' : ''} onClick={() => { setDesktopPanel(null); onSelectPlots?.(); }}><span className="buyer-property-type-radio" aria-hidden="true"><i /></span>Plots</button>
            <button type="button" role="option" aria-selected={selectedPropertyType === 'flats'} className={selectedPropertyType === 'flats' ? 'active' : ''} onClick={() => { setDesktopPanel(null); onSelectFlats?.(); }}><span className="buyer-property-type-radio" aria-hidden="true"><i /></span>Flats</button>
          </div>}
        </div>
        {selectedPropertyType !== 'flats' && <>
        <div className="buyer-desktop-filter-control">
          <button type="button" className={`buyer-desktop-filter-chip budget ${desktopPanel === 'budget' ? 'active' : ''}`} onClick={() => choosePanel('budget')} aria-haspopup="dialog" aria-expanded={desktopPanel === 'budget'}><BadgeIndianRupee size={16} /><span>Budget</span><ChevronDown size={14} className="buyer-desktop-filter-chevron" /></button>
          {desktopPanel === 'budget' && <section className="buyer-desktop-budget-panel" aria-label="Budget range"><header><span>1-guntha budget</span><strong>{money(budgetMin)} – {money(budgetMax)}</strong></header><div className="buyer-desktop-dual-range" style={{ '--range-start': `${((budgetMin - 400000) / 4600000) * 100}%`, '--range-end': `${((budgetMax - 400000) / 4600000) * 100}%` }}><input type="range" min="400000" max="5000000" step="100000" value={budgetMin} onChange={(event) => updateFilters({ budgetMin: Math.min(Number(event.target.value), budgetMax - 100000) })} aria-label="Minimum budget" /><input type="range" min="400000" max="5000000" step="100000" value={budgetMax} onChange={(event) => updateFilters({ budgetMax: Math.max(Number(event.target.value), budgetMin + 100000) })} aria-label="Maximum budget" /></div><footer><span>{money(budgetMin)}</span><span>{money(budgetMax)}</span></footer></section>}
        </div>
        <div className="buyer-desktop-filter-control">
          <button type="button" className={`buyer-desktop-filter-chip zone ${desktopPanel === 'zone' || selectedZones.length ? 'active' : ''}`} onClick={() => choosePanel('zone')} aria-haspopup="listbox" aria-expanded={desktopPanel === 'zone'}><MapPin size={16} /><span>Zone</span><ChevronDown size={14} className="buyer-desktop-filter-chevron" /></button>
          {desktopPanel === 'zone' && <div className="buyer-desktop-zone-panel" role="listbox" aria-label="Explore by zone">{zoneOptions.map((zone) => <button key={zone.value} type="button" role="option" aria-selected={selectedZones.includes(zone.value)} className={selectedZones.includes(zone.value) ? 'active' : ''} onClick={() => updateFilters({ landZones: selectedZones.includes(zone.value) ? selectedZones.filter((value) => value !== zone.value) : [...selectedZones, zone.value] })}>{zone.label}</button>)}</div>}
        </div>
        <div className="buyer-desktop-filter-control">
          <button type="button" className={`buyer-desktop-filter-chip transaction-type ${desktopPanel === 'transaction-type' || (mapFilters?.transactionType && mapFilters.transactionType !== 'buy') ? 'active' : ''}`} onClick={() => choosePanel('transaction-type')} aria-haspopup="listbox" aria-expanded={desktopPanel === 'transaction-type'}><KeyRound size={16} /><span>{mapFilters?.transactionType === 'rent' ? 'Rent' : mapFilters?.transactionType === 'all' ? 'All' : 'Buy'}</span><ChevronDown size={14} className="buyer-desktop-filter-chevron" /></button>
          {desktopPanel === 'transaction-type' && <div className="buyer-desktop-transaction-type-panel" role="listbox" aria-label="Property purpose">
            <button type="button" role="option" aria-selected={!mapFilters?.transactionType || mapFilters?.transactionType === 'buy'} className={(!mapFilters?.transactionType || mapFilters?.transactionType === 'buy') ? 'active' : ''} onClick={() => { updateFilters({ transactionType: 'buy' }); setDesktopPanel(null); }}><span className="buyer-property-type-radio" aria-hidden="true"><i /></span>Buy</button>
            <button type="button" role="option" aria-selected={mapFilters?.transactionType === 'rent'} className={mapFilters?.transactionType === 'rent' ? 'active' : ''} onClick={() => { updateFilters({ transactionType: 'rent' }); setDesktopPanel(null); }}><span className="buyer-property-type-radio" aria-hidden="true"><i /></span>Rent</button>
            <button type="button" role="option" aria-selected={mapFilters?.transactionType === 'all'} className={mapFilters?.transactionType === 'all' ? 'active' : ''} onClick={() => { updateFilters({ transactionType: 'all' }); setDesktopPanel(null); }}><span className="buyer-property-type-radio" aria-hidden="true"><i /></span>All (Buy & Rent)</button>
          </div>}
        </div>
        </>}
      </nav>}
      <div className="buyer-header-account-actions">
        <NotificationCenter notifications={notifications} userId={user?.uid} isAdmin={isAdmin} />
        {user ? <ProfileDropdown
          user={user}
          onThemeToggle={onThemeToggle}
          isDarkMode={isDarkMode}
          permissions={permissions}
          currentView={currentView}
          onViewChange={onViewChange}
          onCustomerSupport={onCustomerSupport}
          onBackToAdmin={onBackToAdmin}
          selectedSeller={selectedSeller}
          onAccountDeleted={onAccountDeleted}
          hideChevron
        /> : <button type="button" className="profile-trigger buyer-signed-out-profile-trigger" aria-label="Sign in to Zinoo" onClick={() => onRequireAuth?.({ type: 'open-account' })}>
          <UserRound size={20} />
        </button>}
      </div>
    </header>
  );
}
