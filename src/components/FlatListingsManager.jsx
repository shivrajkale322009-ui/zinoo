import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Check, ChevronDown, CircleAlert, Clock3, LoaderCircle, Plus, RefreshCw, ShieldCheck, ShieldX } from 'lucide-react';
import FlatListingForm from './FlatListingForm';
import { createFlatListing, loadFlatListingPage, reviewFlatListing, updateFlatListing } from '../services/flatListingService';
import { FLAT_LISTING_CATEGORIES, FLAT_PAGE_SIZE, formatFlatArea, formatFlatPrice } from '../utils/flatListings';
import { isApprovedSellerAccount } from '../utils/permissions';
import './flatListings.css';

const statusLabel = (status = '') => ({
  draft: 'Draft', pending: 'Pending review', approved: 'Approved', active: 'Published', inactive: 'Paused', sold: 'Sold', rejected: 'Changes requested'
}[status] || 'Pending review');

const categoryLabel = (category) => category === FLAT_LISTING_CATEGORIES.NEW_PROJECT ? 'New project' : 'Resale';

export default function FlatListingsManager({
  mode = 'seller',
  user,
  isAdmin = false,
  ownerId = '',
  onCreate,
  onSuccess
}) {
  const adminMode = mode === 'admin';
  const canCreateFlat = isAdmin || isApprovedSellerAccount(user);
  const creationGateMessage = (() => {
    const blockedStatuses = [user?.status, user?.sellerStatus, user?.approvalStatus, user?.reviewStatus]
      .map((value) => String(value ?? '').trim().toLowerCase());
    if (blockedStatuses.includes('pending')) return 'Your Seller account is waiting for approval. You can add a flat after an administrator approves it.';
    if (blockedStatuses.some((status) => ['rejected', 'suspended', 'disabled', 'inactive', 'revoked'].includes(status))) {
      return 'Flat submissions are unavailable for this Seller account. Contact an administrator for help.';
    }
    return 'Only approved Seller accounts can add flats. Complete Seller registration and wait for approval.';
  })();
  const targetOwnerId = ownerId || (!isAdmin ? user?.uid : '');
  const [items, setItems] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState(adminMode ? 'all' : 'mine');
  const [pageStatus, setPageStatus] = useState('loading');
  const [pageError, setPageError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [offset, setOffset] = useState(0);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [editingListing, setEditingListing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [feedback, setFeedback] = useState('');
  const [reviewReasons, setReviewReasons] = useState({});

  const loadListings = useCallback(async ({ append = false } = {}) => {
    if (!user?.uid || (!adminMode && !targetOwnerId)) {
      setPageStatus('error');
      setPageError('Sign in with an authorized account to view flat listings.');
      return;
    }
    setPageStatus(append ? 'loading-more' : 'loading');
    setPageError('');
    try {
      const result = await loadFlatListingPage({
        audience: adminMode || isAdmin ? 'admin' : 'seller',
        actorId: user.uid,
        ownerId: targetOwnerId,
        ...(statusFilter !== 'all' && statusFilter !== 'mine' ? { status: statusFilter } : {}),
        filters: categoryFilter === 'all' ? {} : { listingCategory: categoryFilter },
        sort: 'recent',
        offset: append ? offset : 0,
        pageSize: FLAT_PAGE_SIZE
      });
      setItems((current) => append ? [...current, ...result.items] : result.items);
      setHasMore(result.hasMore);
      setOffset(result.nextOffset);
      setPageStatus('ready');
    } catch (error) {
      console.error('[Zinoo Flats] Unable to load flat listings:', error?.code || error?.message);
      setPageStatus('error');
      setPageError('Flat listings could not be loaded. Check your connection and try again.');
    }
  }, [adminMode, categoryFilter, isAdmin, offset, statusFilter, targetOwnerId, user?.uid]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      if (!user?.uid || (!adminMode && !targetOwnerId)) return;
      setPageStatus('loading');
      setPageError('');
      try {
        const result = await loadFlatListingPage({
          audience: adminMode || isAdmin ? 'admin' : 'seller',
          actorId: user.uid,
          ownerId: targetOwnerId,
          ...(statusFilter !== 'all' && statusFilter !== 'mine' ? { status: statusFilter } : {}),
          filters: categoryFilter === 'all' ? {} : { listingCategory: categoryFilter },
          sort: 'recent',
          offset: 0,
          pageSize: FLAT_PAGE_SIZE
        });
        if (!active) return;
        setItems(result.items);
        setHasMore(result.hasMore);
        setOffset(result.nextOffset);
        setPageStatus('ready');
      } catch (error) {
        if (!active) return;
        console.error('[Zinoo Flats] Unable to load flat listings:', error?.code || error?.message);
        setPageStatus('error');
        setPageError('Flat listings could not be loaded. Check your connection and try again.');
      }
    };
    void run();
    return () => { active = false; };
  }, [adminMode, categoryFilter, isAdmin, refreshNonce, statusFilter, targetOwnerId, user?.uid]);

  const handleSave = async ({ values, rawValues, listingId, ownerId: formOwnerId, existingListing }) => {
    if (!existingListing && !canCreateFlat) {
      setPageError(creationGateMessage);
      return;
    }
    if (existingListing) {
      await updateFlatListing({ listingId: existingListing.id, values: rawValues, actorId: user.uid, isAdmin });
    } else if (typeof onCreate === 'function') {
      await onCreate({ values: rawValues, listingId, ownerId: formOwnerId });
    } else {
      await createFlatListing({ values: rawValues, listingId, ownerId: formOwnerId, actorId: user.uid, isAdmin });
    }
    setEditingListing(null);
    setShowForm(false);
    const message = existingListing
      ? (isAdmin ? 'Flat listing updated.' : 'Flat listing updated and sent for review.')
      : 'Flat listing submitted for review.';
    setFeedback(message);
    setRefreshNonce((value) => value + 1);
    onSuccess?.(message);
  };

  const handleReview = async (listing, decision) => {
    setBusyId(listing.id);
    setFeedback('');
    try {
      await reviewFlatListing({
        listingId: listing.id,
        decision,
        reason: reviewReasons[listing.id] || '',
        reviewerId: user.uid
      });
      setFeedback(decision === 'active' ? 'Flat listing published.' : decision === 'rejected' ? 'Review feedback sent to the seller.' : `Flat listing ${decision === 'sold' ? 'marked sold' : 'paused'}.`);
      setRefreshNonce((value) => value + 1);
    } catch (error) {
      console.error('[Zinoo Flats] Review action failed:', error?.code || error?.message);
      setPageError('That review action could not be saved. Refresh and try again.');
    } finally {
      setBusyId('');
    }
  };

  if (!adminMode && !user?.uid) return <div className="flat-listings-access-state" role="alert">Sign in with a seller account to manage flat listings.</div>;
  if (adminMode && !isAdmin) return <div className="flat-listings-access-state" role="alert">Only administrators can review flat listings.</div>;

  if (showForm && !editingListing && !canCreateFlat) {
    return <div className="flat-listings-access-state" role="alert"><ShieldX size={28} /><strong>Seller approval required</strong><p>{creationGateMessage}</p><button type="button" className="flat-secondary-button" onClick={() => setShowForm(false)}>Back to flats</button></div>;
  }

  if (showForm || editingListing) return <FlatListingForm
    key={editingListing?.id || `new-flat-${refreshNonce}`}
    user={user}
    isAdmin={isAdmin}
    ownerId={ownerId || editingListing?.ownerId || user?.uid || ''}
    listing={editingListing}
    onSave={handleSave}
    onCancel={() => { setShowForm(false); setEditingListing(null); }}
  />;

  return <section className={`flat-listings-manager ${adminMode ? 'admin-mode' : 'seller-mode'}`} aria-label={adminMode ? 'Manage flat listings' : 'Your flat listings'}>
    <header className="flat-manager-header">
      <div><span className="flat-manager-eyebrow">{adminMode ? 'Admin review' : 'Seller workspace'}</span><h2>{adminMode ? 'Flat listings' : 'Your flats'}</h2><p>{adminMode ? 'Review buyer-ready homes and manage publication status.' : 'Create purchase listings for resale and new residential projects.'}</p></div>
      {!adminMode && canCreateFlat && <button type="button" className="flat-primary-button" onClick={() => { setFeedback(''); setPageError(''); setShowForm(true); }}><Plus size={17} /> Add a flat</button>}
    </header>

    {!adminMode && !canCreateFlat && <div className="flat-manager-create-gate" role="status"><ShieldX size={18} /><div><strong>Seller approval required to add a flat</strong><p>{creationGateMessage}</p></div></div>}

    <div className="flat-manager-toolbar">
      <div className="flat-filter-group" role="group" aria-label="Filter by listing category">
        {[['all', 'All flats'], [FLAT_LISTING_CATEGORIES.RESALE, 'Resale'], [FLAT_LISTING_CATEGORIES.NEW_PROJECT, 'New projects']].map(([value, label]) => <button key={value} type="button" className={categoryFilter === value ? 'active' : ''} onClick={() => { setCategoryFilter(value); setOffset(0); }}>{label}</button>)}
      </div>
      {adminMode && <label className="flat-status-select"><span>Status</span><select value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value); setOffset(0); }}>
        <option value="all">All statuses</option><option value="pending">Pending review</option><option value="active">Published</option><option value="rejected">Changes requested</option><option value="inactive">Paused</option><option value="sold">Sold</option>
      </select><ChevronDown size={14} aria-hidden="true" /></label>}
      {!adminMode && <span className="flat-manager-review-note"><Clock3 size={15} /> New and updated listings are sent for review.</span>}
    </div>

    {feedback && <p className="flat-manager-feedback" role="status"><Check size={16} /> {feedback}</p>}
    {pageError && <p className="flat-form-inline-error" role="alert"><CircleAlert size={16} /> {pageError}</p>}
    {pageStatus === 'loading' && <div className="flat-manager-state" role="status"><LoaderCircle className="flat-listing-spinner" size={22} /><span>Loading flat listings…</span></div>}
    {pageStatus === 'error' && <div className="flat-manager-state"><CircleAlert size={25} /><strong>Listings unavailable</strong><p>{pageError}</p><button type="button" className="flat-secondary-button" onClick={() => setRefreshNonce((value) => value + 1)}><RefreshCw size={16} /> Try again</button></div>}
    {pageStatus === 'ready' && items.length === 0 && <div className="flat-manager-state"><Building2 size={27} /><strong>{adminMode ? 'No flat listings in this view' : 'No flats listed yet'}</strong><p>{adminMode ? 'Submitted resale and new-project flats will appear here.' : canCreateFlat ? 'Add a resale flat or a flat in a new residential project to get started.' : 'Your listings will appear here after they are submitted.'}</p>{!adminMode && canCreateFlat && <button type="button" className="flat-primary-button" onClick={() => { setPageError(''); setShowForm(true); }}><Plus size={17} /> Add a flat</button>}</div>}

    {items.length > 0 && <div className="flat-manager-grid">
      {items.map((listing) => {
        const canAdminReview = adminMode && ['pending', 'rejected', 'approved', 'active', 'inactive'].includes(listing.status);
        const canEditCard = isAdmin || ['draft', 'pending', 'approved', 'active', 'rejected', 'inactive'].includes(listing.status);
        return <article className="flat-manager-card" key={listing.id}>
          <div
            className="flat-manager-card-open"
            role={canEditCard ? 'button' : undefined}
            tabIndex={canEditCard ? 0 : undefined}
            aria-label={canEditCard ? `Edit ${listing.title || 'flat listing'}` : undefined}
            onClick={() => canEditCard && setEditingListing(listing)}
            onKeyDown={(event) => {
              if (!canEditCard || !['Enter', ' '].includes(event.key)) return;
              event.preventDefault();
              setEditingListing(listing);
            }}
          >
            <div className="flat-manager-card-image">
              {listing.primaryImage ? <img src={listing.primaryImage} alt={listing.title ? `Cover photo for ${listing.title}` : 'Flat listing cover'} loading="lazy" /> : <span><Building2 size={26} /></span>}
              <b className={`flat-status-badge status-${listing.status || 'pending'}`}>{statusLabel(listing.status)}</b>
            </div>
            <div className="flat-manager-card-body">
              <div className="flat-manager-card-labels"><span>{categoryLabel(listing.listingCategory)}</span>{listing.listingCategory === FLAT_LISTING_CATEGORIES.NEW_PROJECT && listing.projectName && <span>{listing.projectName}</span>}</div>
              <h3>{listing.title || 'Untitled flat'}</h3>
              <strong className="flat-card-price">{formatFlatPrice(listing.price)}</strong>
              <p className="flat-card-location">{[listing.locality, listing.city, listing.state].filter(Boolean).join(', ') || 'Location not provided'}</p>
              <div className="flat-card-facts"><span>{String(listing.bhkConfiguration || 'Flat').replaceAll('_', ' ').toUpperCase()}</span><span>{formatFlatArea(listing.carpetArea, listing.carpetAreaUnit)} carpet</span>{listing.possessionStatus && <span>{listing.possessionStatus === 'ready_to_move' ? 'Ready to move' : 'Under construction'}</span>}</div>
              {listing.reviewNote && listing.status === 'rejected' && <p className="flat-review-note"><ShieldX size={15} /> {listing.reviewNote}</p>}
            </div>
          </div>
          {canAdminReview && <div className="flat-admin-actions">
              {['pending', 'rejected', 'approved', 'inactive'].includes(listing.status) && <button type="button" className="flat-publish-button" disabled={busyId === listing.id} onClick={() => void handleReview(listing, 'active')}>
                {busyId === listing.id ? <LoaderCircle size={15} className="flat-listing-spinner" /> : <ShieldCheck size={15} />} Publish
              </button>}
              {listing.status === 'pending' && <div className="flat-reject-controls"><input maxLength={1000} value={reviewReasons[listing.id] || ''} onChange={(event) => setReviewReasons((current) => ({ ...current, [listing.id]: event.target.value }))} placeholder="Review note (required to reject)" aria-label={`Review note for ${listing.title}`} /><button type="button" className="flat-reject-button" disabled={busyId === listing.id || !(reviewReasons[listing.id] || '').trim()} onClick={() => void handleReview(listing, 'rejected')}><ShieldX size={15} /> Reject</button></div>}
              {listing.status === 'active' && <><button type="button" className="flat-secondary-button" disabled={busyId === listing.id} onClick={() => void handleReview(listing, 'inactive')}>Pause</button><button type="button" className="flat-secondary-button" disabled={busyId === listing.id} onClick={() => void handleReview(listing, 'sold')}>Mark sold</button></>}
              {listing.status === 'inactive' && <button type="button" className="flat-secondary-button" disabled={busyId === listing.id} onClick={() => void handleReview(listing, 'sold')}>Mark sold</button>}
          </div>}
        </article>;
      })}
    </div>}

    {hasMore && pageStatus !== 'loading' && <div className="flat-manager-load-more"><button type="button" className="flat-secondary-button" disabled={pageStatus === 'loading-more'} onClick={() => void loadListings({ append: true })}>{pageStatus === 'loading-more' ? <LoaderCircle size={16} className="flat-listing-spinner" /> : <Plus size={16} />} Show more flats</button></div>}
  </section>;
}
