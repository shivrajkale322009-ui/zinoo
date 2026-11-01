import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpDown, Building2, CalendarDays, Check, ChevronDown, LoaderCircle, MapPin, MessageCircle, Plus, Ruler, Shield, Sparkles, X } from 'lucide-react';
import { getFlatListing, loadFlatListingPage } from '../services/flatListingService';
import { trackLead, trackViewContent } from '../utils/metaPixel';
import {
  FLAT_AREA_UNITS,
  FLAT_BHK_OPTIONS,
  FLAT_FURNISHING_OPTIONS,
  FLAT_LISTING_CATEGORIES,
  FLAT_POSSESSION_OPTIONS,
  FLAT_PAGE_SIZE,
  formatFlatArea,
  formatFlatPrice,
  buildFlatInterestRecords,
  findExistingFlatLead,
  normalizeFlatSearchFilters
} from '../utils/flatListings';
import BuyerAsyncState from './Buyer/Shared/BuyerAsyncState';
import './flatListings.css';

const categoryText = (category) => category === FLAT_LISTING_CATEGORIES.NEW_PROJECT ? 'New project' : 'Resale';
const bhkText = (value) => value === 'studio' ? 'Studio' : value === '6bhk_plus' ? '6+ BHK' : String(value || '').toUpperCase();
const today = () => new Date().toISOString().split('T')[0];
const phoneKey = (value) => String(value || '').replace(/\D/g, '').slice(-10);

const emptyFilters = () => ({
  listingCategory: '', city: '', locality: '', minPrice: '', maxPrice: '', bhkConfiguration: '',
  minCarpetArea: '', maxCarpetArea: '', areaUnit: FLAT_AREA_UNITS.SQ_FT, furnishingStatus: '', possessionStatus: ''
});

export default function BuyerFlatsScreen({
  listingId = '',
  user,
  buyerProfile,
  leads = [],
  addLead,
  updateLead,
  addVisit,
  onRequireAuth,
  onRouteChange,
  isAdmin = false
}) {
  const [draftFilters, setDraftFilters] = useState(emptyFilters);
  const [appliedFilters, setAppliedFilters] = useState(emptyFilters);
  const [sort, setSort] = useState('recent');
  const [items, setItems] = useState([]);
  const [loadingState, setLoadingState] = useState('loading');
  const [error, setError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [filterError, setFilterError] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailStatus, setDetailStatus] = useState('idle');
  const [detailRetryNonce, setDetailRetryNonce] = useState(0);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [contactMode, setContactMode] = useState('');
  const [contactForm, setContactForm] = useState({
    name: buyerProfile?.displayName || buyerProfile?.name || user?.displayName || '',
    phone: buyerProfile?.phoneNumber || buyerProfile?.phone || user?.phoneNumber || '',
    date: '',
    time: '11:00 AM'
  });
  const [contactSaving, setContactSaving] = useState(false);
  const [contactError, setContactError] = useState('');
  const [contactSuccess, setContactSuccess] = useState('');
  const contactLockRef = useRef(false);

  useEffect(() => {
    let active = true;
    if (!listingId) {
      setDetail(null);
      setDetailStatus('idle');
      setActiveImageIndex(0);
      return undefined;
    }
    setDetail(null);
    setDetailStatus('loading');
    getFlatListing(listingId).then((listing) => {
      if (!active) return;
      if (!listing || listing.propertyType !== 'flat' || listing.transactionType !== 'buy'
        || (listing.status !== 'active' && listing.ownerId !== user?.uid && !isAdmin)) {
        setDetailStatus('not-found');
        return;
      }
      setDetail(listing);
      trackViewContent({ id: listing.id, name: listing.title });
      setDetailStatus('ready');
    }).catch((loadError) => {
      if (!active) return;
      console.error('[Zinoo Flats] Flat detail could not be loaded:', loadError?.code || loadError?.message);
      setDetailStatus('error');
    });
    return () => { active = false; };
  }, [detailRetryNonce, isAdmin, listingId, user?.uid]);

  useEffect(() => {
    let active = true;
    if (listingId) return () => { active = false; };
    setLoadingState('loading');
    setError('');
    loadFlatListingPage({
      audience: 'public',
      filters: normalizeFlatSearchFilters(appliedFilters),
      sort,
      offset: 0,
      pageSize: FLAT_PAGE_SIZE
    }).then((result) => {
      if (!active) return;
      setItems(result.items);
      setOffset(result.nextOffset);
      setHasMore(result.hasMore);
      setLoadingState('ready');
    }).catch((loadError) => {
      if (!active) return;
      console.error('[Zinoo Flats] Buyer listings could not be loaded:', loadError?.code || loadError?.message);
      setError('Flat listings could not be loaded right now. Check your connection and try again.');
      setLoadingState('error');
    });
    return () => { active = false; };
  }, [appliedFilters, listingId, refreshNonce, sort]);

  const loadMore = async () => {
    if (loadingState === 'loading-more' || !hasMore) return;
    setLoadingState('loading-more');
    setError('');
    try {
      const result = await loadFlatListingPage({
        audience: 'public', filters: normalizeFlatSearchFilters(appliedFilters), sort, offset, pageSize: FLAT_PAGE_SIZE
      });
      setItems((current) => [...current, ...result.items]);
      setOffset(result.nextOffset);
      setHasMore(result.hasMore);
      setLoadingState('ready');
    } catch (loadError) {
      console.error('[Zinoo Flats] Next listing page could not be loaded:', loadError?.code || loadError?.message);
      setError('More flats could not be loaded. Please try again.');
      setLoadingState('ready');
    }
  };

  const applyFilters = (event) => {
    event.preventDefault();
    setFilterError('');
    const minPrice = draftFilters.minPrice.trim() ? Number(draftFilters.minPrice) : null;
    const maxPrice = draftFilters.maxPrice.trim() ? Number(draftFilters.maxPrice) : null;
    const minArea = draftFilters.minCarpetArea.trim() ? Number(draftFilters.minCarpetArea) : null;
    const maxArea = draftFilters.maxCarpetArea.trim() ? Number(draftFilters.maxCarpetArea) : null;
    if (minPrice !== null && (!Number.isFinite(minPrice) || minPrice <= 0)
      || maxPrice !== null && (!Number.isFinite(maxPrice) || maxPrice <= 0)
      || minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
      setFilterError('Enter a valid price range, with the minimum below the maximum.');
      return;
    }
    if (minArea !== null && (!Number.isFinite(minArea) || minArea <= 0)
      || maxArea !== null && (!Number.isFinite(maxArea) || maxArea <= 0)
      || minArea !== null && maxArea !== null && minArea > maxArea) {
      setFilterError('Enter a valid carpet-area range, with the minimum below the maximum.');
      return;
    }
    setAppliedFilters({ ...draftFilters });
  };

  const resetFilters = () => {
    setDraftFilters(emptyFilters());
    setAppliedFilters(emptyFilters());
    setSort('recent');
    setFilterError('');
  };

  const startEnquiry = (mode) => {
    if (!user?.uid) {
      onRequireAuth?.({ type: 'flat-enquiry', listingId: detail?.id });
      return;
    }
    setContactForm((current) => ({
      ...current,
      name: current.name || buyerProfile?.displayName || buyerProfile?.name || user?.displayName || '',
      phone: current.phone || buyerProfile?.phoneNumber || buyerProfile?.phone || user?.phoneNumber || '',
      date: current.date || today()
    }));
    setContactMode(mode);
    setContactError('');
    setContactSuccess('');
  };

  const submitContact = async (event) => {
    event.preventDefault();
    if (contactLockRef.current || !detail) return;
    const digits = phoneKey(contactForm.phone);
    if (contactForm.name.trim().length < 2 || digits.length !== 10) {
      setContactError('Enter your name and a valid 10-digit mobile number.');
      return;
    }
    if (contactMode === 'visit' && !contactForm.date) {
      setContactError('Choose a preferred visit date.');
      return;
    }

    contactLockRef.current = true;
    setContactSaving(true);
    setContactError('');
    try {
      const { lead: leadRecord, visit: visitRecord } = buildFlatInterestRecords({
        listing: detail,
        userId: user.uid,
        name: contactForm.name,
        phone: digits,
        mode: contactMode,
        date: contactForm.date,
        time: contactForm.time,
        createdDate: today()
      });
      const existingLead = findExistingFlatLead(leads, digits, user.uid);
      if (existingLead && updateLead) await updateLead({ ...existingLead, ...leadRecord });
      else if (addLead) await addLead(leadRecord);
      else throw new Error('Enquiry service is not ready.');

      if (contactMode === 'visit') {
        if (!addVisit) throw new Error('Visit service is not ready.');
        await addVisit(visitRecord);
      }
      trackLead({ project: { id: detail.id, name: detail.title }, leadType: contactMode === 'visit' ? 'flat_visit' : 'flat_enquiry' });
      setContactSuccess(contactMode === 'visit' ? 'Your visit request is in the seller’s follow-up queue.' : 'Your enquiry is in the seller’s follow-up queue.');
    } catch (submitError) {
      console.error('[Zinoo Flats] Enquiry could not be saved:', submitError?.code || submitError?.message);
      setContactError('We could not save this request. Please check your connection and try again.');
    } finally {
      contactLockRef.current = false;
      setContactSaving(false);
    }
  };

  if (listingId) {
    if (detailStatus === 'loading' || detailStatus === 'idle') return <main className="buyer-primary-screen buyer-flats-screen"><div className="buyer-primary-screen-inner"><BuyerAsyncState type="loading" compact title="Loading flat details" description="The property information will appear here shortly." /></div></main>;
    if (detailStatus !== 'ready' || !detail) return <main className="buyer-primary-screen buyer-flats-screen"><div className="buyer-primary-screen-inner"><BuyerAsyncState
      type={detailStatus === 'not-found' ? 'empty' : 'error'}
      title={detailStatus === 'not-found' ? 'Flat listing unavailable' : 'Flat details couldn’t load'}
      description={detailStatus === 'not-found' ? 'This listing may have been removed or the link may be incorrect.' : 'Check your connection and try loading this listing again.'}
      actionLabel={detailStatus === 'error' ? 'Try again' : 'Browse flats'}
      onAction={detailStatus === 'error' ? () => setDetailRetryNonce((value) => value + 1) : () => onRouteChange?.('')}
      secondaryActionLabel={detailStatus === 'error' ? 'Browse flats' : undefined}
      onSecondaryAction={detailStatus === 'error' ? () => onRouteChange?.('') : undefined}
    /></div></main>;
    const images = Array.isArray(detail.images) ? detail.images : [];
    const hero = images[activeImageIndex]?.url || detail.primaryImage || '';
    const locationText = [detail.address, detail.locality, detail.city, detail.state].filter(Boolean).join(', ');
    const googleMapsUrl = Number.isFinite(Number(detail.latitude)) && Number.isFinite(Number(detail.longitude))
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${detail.latitude},${detail.longitude}`)}` : '';
    return <main className="buyer-primary-screen buyer-flats-screen" aria-label={`Flat details for ${detail.title}`}>
      <div className="buyer-primary-screen-inner">
        <button type="button" className="flat-buyer-back" onClick={() => onRouteChange?.('')}><ArrowLeft size={18} /> All flats</button>
        <section className="flat-detail-layout">
          <div className="flat-detail-main">
            <div className="flat-detail-gallery">
              {hero ? <img className="flat-detail-hero" src={hero} alt={detail.title || 'Flat photo'} /> : <div className="flat-detail-placeholder"><Building2 size={40} /><span>Photo unavailable</span></div>}
              {images.length > 1 && <div className="flat-detail-thumbnails" aria-label="Flat images">{images.map((image, index) => <button key={`${image.storagePath}-${index}`} type="button" className={activeImageIndex === index ? 'active' : ''} onClick={() => setActiveImageIndex(index)} aria-label={`View photo ${index + 1}`}><img src={image.url} alt="" /></button>)}</div>}
            </div>
            <div className="flat-detail-content">
              <div className="flat-detail-badges"><span>{categoryText(detail.listingCategory)}</span><span>{detail.possessionStatus === 'ready_to_move' ? 'Ready to move' : 'Under construction'}</span></div>
              <h1>{detail.title}</h1>
              <p className="flat-detail-location"><MapPin size={17} /> {locationText || 'Location not provided'}</p>
              <div className="flat-detail-price"><strong>{formatFlatPrice(detail.price)}</strong><small>Purchase price</small></div>
              <section className="flat-detail-specs" aria-label="Property information">
                <h2>Property information</h2>
                <div><Building2 size={18} /><span><small>Configuration</small><strong>{bhkText(detail.bhkConfiguration)}</strong></span></div>
                <div><Ruler size={18} /><span><small>Carpet area</small><strong>{formatFlatArea(detail.carpetArea, detail.carpetAreaUnit)}</strong></span></div>
                {detail.builtUpArea && <div><Ruler size={18} /><span><small>Built-up area</small><strong>{formatFlatArea(detail.builtUpArea, detail.builtUpAreaUnit)}</strong></span></div>}
                {detail.floorNumber !== undefined && <div><Building2 size={18} /><span><small>Floor</small><strong>{detail.floorNumber}{detail.totalFloors ? ` of ${detail.totalFloors}` : ''}</strong></span></div>}
                {detail.furnishingStatus && <div><Sparkles size={18} /><span><small>Furnishing</small><strong>{detail.furnishingStatus.replaceAll('_', ' ')}</strong></span></div>}
                {detail.bathrooms !== null && detail.bathrooms !== undefined && <div><span className="flat-detail-fact-icon">B</span><span><small>Bathrooms</small><strong>{detail.bathrooms}</strong></span></div>}
                {detail.balconyCount !== null && detail.balconyCount !== undefined && <div><span className="flat-detail-fact-icon">↗</span><span><small>Balconies</small><strong>{detail.balconyCount}</strong></span></div>}
                {detail.parkingAvailable && <div><Check size={18} /><span><small>Parking</small><strong>Available</strong></span></div>}
                {detail.listingCategory === FLAT_LISTING_CATEGORIES.RESALE && detail.propertyAgeYears !== undefined && <div><CalendarDays size={18} /><span><small>Property age</small><strong>{detail.propertyAgeYears} years</strong></span></div>}
              </section>
              {detail.listingCategory === FLAT_LISTING_CATEGORIES.NEW_PROJECT && <section className="flat-detail-project"><h2>Project details</h2><dl><div><dt>Project</dt><dd>{detail.projectName || 'Not provided'}</dd></div><div><dt>Developer</dt><dd>{detail.developer || 'Not provided'}</dd></div>{detail.expectedCompletionDate && <div><dt>Expected completion</dt><dd>{new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(new Date(`${detail.expectedCompletionDate}T00:00:00`))}</dd></div>}</dl></section>}
              {detail.amenities?.length > 0 && <section className="flat-detail-amenities"><h2>Amenities</h2><ul>{detail.amenities.map((amenity) => <li key={amenity}>{amenity}</li>)}</ul></section>}
              {detail.description && <section className="flat-detail-description"><h2>About this flat</h2><p>{detail.description}</p></section>}
              <section className="flat-detail-map"><h2>Location</h2><p>{locationText || 'Location not provided'}</p>{googleMapsUrl && <a href={googleMapsUrl} target="_blank" rel="noopener noreferrer"><MapPin size={16} /> Open map</a>}</section>
              <p className="flat-detail-trust-note"><Shield size={15} /> Listing details are provided by the seller. Check all documents and claims before purchase.</p>
            </div>
          </div>
          <aside className="flat-detail-contact-card"><span>Interested in this flat?</span><h2>Ask about this home</h2><p>Send a question or request a viewing. The seller will follow up through Zinoo.</p><button type="button" className="flat-primary-button" onClick={() => startEnquiry('enquiry')}><MessageCircle size={17} /> Enquire about this flat</button><button type="button" className="flat-secondary-button" onClick={() => startEnquiry('visit')}><CalendarDays size={17} /> Schedule a visit</button></aside>
        </section>
      </div>

      {contactMode && <div className="flat-contact-backdrop" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target && !contactSaving) setContactMode(''); }}>
        <section className="flat-contact-dialog" role="dialog" aria-modal="true" aria-labelledby="flat-contact-title">
          <header><div><span>{contactMode === 'visit' ? 'Property visit' : 'Buyer enquiry'}</span><h2 id="flat-contact-title">{contactMode === 'visit' ? 'Request a viewing' : 'Ask about this flat'}</h2></div><button type="button" onClick={() => setContactMode('')} disabled={contactSaving} aria-label="Close"><X size={19} /></button></header>
          {contactSuccess ? <div className="flat-contact-success" role="status"><Check size={27} /><strong>Request received</strong><p>{contactSuccess}</p><button type="button" className="flat-primary-button" onClick={() => { setContactMode(''); setContactSuccess(''); }}>Done</button></div> : <form onSubmit={submitContact}>
            <p>This request will be connected to <strong>{detail.title}</strong> in the existing lead workspace.</p>
            <label className="flat-field"><span>Your name</span><input required minLength={2} maxLength={120} value={contactForm.name} onChange={(event) => setContactForm((current) => ({ ...current, name: event.target.value }))} autoComplete="name" /></label>
            <label className="flat-field"><span>Mobile number</span><input required type="tel" inputMode="tel" maxLength={18} value={contactForm.phone} onChange={(event) => setContactForm((current) => ({ ...current, phone: event.target.value }))} autoComplete="tel" /></label>
            {contactMode === 'visit' && <div className="flat-contact-visit-fields"><label className="flat-field"><span>Preferred date</span><input required type="date" min={today()} value={contactForm.date} onChange={(event) => setContactForm((current) => ({ ...current, date: event.target.value }))} /></label><label className="flat-field"><span>Preferred time</span><select value={contactForm.time} onChange={(event) => setContactForm((current) => ({ ...current, time: event.target.value }))}><option>09:00 AM</option><option>11:00 AM</option><option>02:00 PM</option><option>04:30 PM</option></select></label></div>}
            {contactError && <p className="flat-form-inline-error" role="alert">{contactError}</p>}
            <button type="submit" className="flat-primary-button" disabled={contactSaving}>{contactSaving ? <LoaderCircle size={17} className="flat-listing-spinner" /> : contactMode === 'visit' ? <CalendarDays size={17} /> : <MessageCircle size={17} />}{contactSaving ? 'Sending…' : contactMode === 'visit' ? 'Send visit request' : 'Send enquiry'}</button>
          </form>}
        </section>
      </div>}
    </main>;
  }

  return <main className="buyer-primary-screen buyer-flats-screen" aria-label="Flats available to buy">
    <div className="buyer-primary-screen-inner">
      <header className="buyer-primary-screen-heading flat-market-heading"><div><span>Buy a flat</span><h1>Find your next home</h1><p>Compare resale homes and flats in new residential projects.</p></div><div className="flat-market-trust"><Shield size={17} /> Browse details before contacting a seller</div></header>
      <form className="flat-market-filters" onSubmit={applyFilters}>
        <div className="flat-filter-grid">
          <label className="flat-field"><span>Listing category</span><select value={draftFilters.listingCategory} onChange={(event) => setDraftFilters((current) => ({ ...current, listingCategory: event.target.value }))}><option value="">All flats</option><option value="resale">Resale flats</option><option value="new_project">New project flats</option></select></label>
          <label className="flat-field"><span>City</span><input value={draftFilters.city} maxLength={100} onChange={(event) => setDraftFilters((current) => ({ ...current, city: event.target.value }))} placeholder="Any city" /></label>
          <label className="flat-field"><span>Locality</span><input value={draftFilters.locality} maxLength={120} onChange={(event) => setDraftFilters((current) => ({ ...current, locality: event.target.value }))} placeholder="Any locality" /></label>
          <label className="flat-field"><span>BHK</span><select value={draftFilters.bhkConfiguration} onChange={(event) => setDraftFilters((current) => ({ ...current, bhkConfiguration: event.target.value }))}><option value="">Any configuration</option>{FLAT_BHK_OPTIONS.map((item) => <option key={item} value={item}>{bhkText(item)}</option>)}</select></label>
          <label className="flat-field"><span>Minimum price (₹)</span><input type="number" min="1" step="1000" value={draftFilters.minPrice} onChange={(event) => setDraftFilters((current) => ({ ...current, minPrice: event.target.value }))} placeholder="No minimum" /></label>
          <label className="flat-field"><span>Maximum price (₹)</span><input type="number" min="1" step="1000" value={draftFilters.maxPrice} onChange={(event) => setDraftFilters((current) => ({ ...current, maxPrice: event.target.value }))} placeholder="No maximum" /></label>
          <label className="flat-field"><span>Minimum carpet area</span><input type="number" min="1" step="1" value={draftFilters.minCarpetArea} onChange={(event) => setDraftFilters((current) => ({ ...current, minCarpetArea: event.target.value }))} placeholder="No minimum" /></label>
          <label className="flat-field"><span>Maximum carpet area</span><input type="number" min="1" step="1" value={draftFilters.maxCarpetArea} onChange={(event) => setDraftFilters((current) => ({ ...current, maxCarpetArea: event.target.value }))} placeholder="No maximum" /></label>
          <label className="flat-field"><span>Area unit</span><select value={draftFilters.areaUnit} onChange={(event) => setDraftFilters((current) => ({ ...current, areaUnit: event.target.value }))}><option value="sq_ft">Square feet</option><option value="sq_m">Square metres</option></select></label>
          <label className="flat-field"><span>Furnishing</span><select value={draftFilters.furnishingStatus} onChange={(event) => setDraftFilters((current) => ({ ...current, furnishingStatus: event.target.value }))}><option value="">Any</option>{FLAT_FURNISHING_OPTIONS.map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}</select></label>
          <label className="flat-field"><span>Possession</span><select value={draftFilters.possessionStatus} onChange={(event) => setDraftFilters((current) => ({ ...current, possessionStatus: event.target.value }))}><option value="">Any</option>{FLAT_POSSESSION_OPTIONS.map((item) => <option key={item} value={item}>{item === 'ready_to_move' ? 'Ready to move' : 'Under construction'}</option>)}</select></label>
          <label className="flat-field"><span>Sort by</span><select value={sort} onChange={(event) => setSort(event.target.value)}><option value="recent">Recently added</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option></select></label>
        </div>
        {filterError && <p className="flat-form-inline-error" role="alert">{filterError}</p>}
        <div className="flat-filter-actions"><button type="button" className="flat-secondary-button" onClick={resetFilters}>Reset filters</button><button type="submit" className="flat-primary-button"><ChevronDown size={16} /> Show matching flats</button></div>
      </form>

      <section className="flat-market-results" aria-label="Matching flats" aria-live="polite">
        {loadingState === 'loading' && <BuyerAsyncState type="loading" compact title="Finding flats" description="We’re checking current listings against your filters." />}
        {loadingState === 'error' && <BuyerAsyncState type="error" compact title="Flats couldn’t load" description={error} actionLabel="Try again" onAction={() => setRefreshNonce((value) => value + 1)} />}
        {loadingState === 'ready' && items.length === 0 && <BuyerAsyncState type="empty" icon={Building2} compact title="No matching flats yet" description="Try widening the price or area range. New listings appear here after review." actionLabel="Clear filters" onAction={resetFilters} />}
        {items.length > 0 && <>
          <header className="flat-market-results-heading"><div><h2>Available flats</h2><p>{items.length}{hasMore ? '+' : ''} purchase listings</p></div><span><ArrowUpDown size={15} /> {sort === 'price_asc' ? 'Lowest price first' : sort === 'price_desc' ? 'Highest price first' : 'Recently added'}</span></header>
          {error && <BuyerAsyncState type="error" compact title="More flats couldn’t load" description={error} actionLabel="Retry" onAction={() => void loadMore()} />}
          <div className="flat-market-grid">{items.map((listing) => <article className="flat-market-card" key={listing.id}>
            <button type="button" className="flat-market-card-open" onClick={() => onRouteChange?.(listing.id)} aria-label={`View details for ${listing.title}`}>
              <div className="flat-market-card-image">{listing.primaryImage ? <img src={listing.primaryImage} alt={listing.title ? `Cover photo for ${listing.title}` : 'Flat listing cover'} loading="lazy" /> : <span><Building2 size={28} /></span>}<b>{categoryText(listing.listingCategory)}</b></div>
              <div className="flat-market-card-copy"><strong className="flat-market-price">{formatFlatPrice(listing.price)}</strong><h3>{listing.title || 'Flat available to buy'}</h3><p className="flat-market-location"><MapPin size={15} /> {[listing.locality, listing.city].filter(Boolean).join(', ') || listing.state || 'Location not provided'}</p><div className="flat-market-card-facts"><span>{bhkText(listing.bhkConfiguration)}</span><span>{formatFlatArea(listing.carpetArea, listing.carpetAreaUnit)}</span>{listing.possessionStatus && <span>{listing.possessionStatus === 'ready_to_move' ? 'Ready' : 'Under construction'}</span>}</div></div>
            </button>
            <button type="button" className="flat-market-view-details" onClick={() => onRouteChange?.(listing.id)}>View details <ArrowLeft size={15} /></button>
          </article>)}</div>
          {hasMore && <div className="flat-market-load-more"><button type="button" className="flat-secondary-button" disabled={loadingState === 'loading-more'} onClick={() => void loadMore()}>{loadingState === 'loading-more' ? <LoaderCircle size={16} className="flat-listing-spinner" /> : <Plus size={16} />} Show more flats</button></div>}
        </>}
      </section>
    </div>
  </main>;
}
