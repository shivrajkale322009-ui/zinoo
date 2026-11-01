import { useState } from 'react';
import { BadgeCheck, Camera, Check, ChevronLeft, ChevronRight, FileCheck2, Gift, Heart, Leaf, MapPin, MessageCircle, Phone, Sparkles } from 'lucide-react';

const FALLBACK_IMAGE = '/property-hero-landscape.png';

const formatPrice = (value) => {
  if (typeof value === 'string') return value;
  const amount = Number(value) || 0;
  if (amount >= 10000000) return `₹${(amount / 10000000).toFixed(amount % 10000000 ? 1 : 0)} Cr`;
  if (amount >= 100000) return `₹${(amount / 100000).toFixed(amount % 100000 ? 1 : 0)} Lakh`;
  return `₹${new Intl.NumberFormat('en-IN').format(amount)}`;
};

const formatCashback = (value) => {
  if (typeof value === 'string') return value;
  return `₹${new Intl.NumberFormat('en-IN').format(Number(value) || 0)}`;
};

const formatExactCashback = (value) => {
  const rawValue = String(value ?? '').trim();
  const numericValue = Number(rawValue.replace(/[^\d.]/g, '')) || 0;
  const amount = /lakh/i.test(rawValue) ? numericValue * 100000 : numericValue;
  return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(amount))}`;
};

export default function PropertyPreviewCard({
  variant,
  propertyId,
  image,
  images = [],
  propertyType = 'Property',
  projectName,
  location,
  startingPrice,
  cashback,
  showNameBadge = false,
  photoCount = 1,
  legalStatus = 'Non-Agriculture Zone',
  titleStatus = 'Clear Title',
  developerName,
  onDeveloperClick,
  callNumber,
  whatsappNumber,
  projectHref,
  onCall,
  onWhatsApp,
  isFavorite = false,
  onFavouriteToggle,
  onClick,
  createdAt
}) {
  const isHomeFeatured = variant === 'home-featured';
  const isSavedFeatured = variant === 'saved-featured';
  const imageSources = [...new Set([image, ...(Array.isArray(images) ? images.map((item) => typeof item === 'string' ? item : item?.url) : [])].filter((source) => typeof source === 'string' && source.trim()))];
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const activeImage = imageSources[activeImageIndex] || image || FALLBACK_IMAGE;
  const linkFeaturedContent = isHomeFeatured && Boolean(projectHref);
  const [imageLoaded, setImageLoaded] = useState(false);

  const isNewListing = createdAt && (() => {
    const createdDate = createdAt.toDate ? createdAt.toDate() : new Date(createdAt);
    const daysSinceCreation = (Date.now() - createdDate.getTime()) / (1000 * 60 * 60 * 24);
    return daysSinceCreation <= 7;
  })();
  const callHref = callNumber ? `tel:${String(callNumber).replace(/[^\d+]/g, '')}` : undefined;
  const whatsappDigits = String(whatsappNumber || callNumber || '').replace(/[^\d]/g, '');
  const whatsappHref = whatsappDigits
    ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(`I'm interested in ${projectName}`)}`
    : undefined;

  const openCard = () => onClick?.(propertyId);
  const openCanonicalLink = (event) => {
    event.stopPropagation();
    if (onClick) {
      event.preventDefault();
      openCard();
    }
  };

  const media = (
    <div className={`property-preview-media ${imageLoaded ? 'is-loaded' : ''}`}>
      <div className="property-preview-skeleton" aria-hidden="true" />
      <img
        key={activeImage}
        src={activeImage}
        alt={projectName}
        loading="lazy"
        decoding="async"
        fetchpriority="low"
        onLoad={() => setImageLoaded(true)}
        onError={(event) => {
          if (!event.currentTarget.src.endsWith(FALLBACK_IMAGE)) event.currentTarget.src = FALLBACK_IMAGE;
        }}
      />
      {isSavedFeatured && <span className="property-preview-property-type">{propertyType}</span>}
      {isSavedFeatured && <button type="button" className={`property-preview-favorite${isFavorite ? ' is-favorite' : ''}`} aria-label={isFavorite ? 'Remove from saved properties' : 'Save property'} title={isFavorite ? 'Remove from saved properties' : 'Save property'} onClick={(event) => { event.stopPropagation(); onFavouriteToggle?.(propertyId); }}><Heart fill={isFavorite ? 'currentColor' : 'none'} /></button>}
      {isSavedFeatured && imageSources.length > 1 && <>
        <button type="button" className="property-preview-gallery-arrow previous" aria-label="Previous property photo" onClick={(event) => { event.stopPropagation(); setActiveImageIndex((index) => (index - 1 + imageSources.length) % imageSources.length); }}><ChevronLeft /></button>
        <button type="button" className="property-preview-gallery-arrow next" aria-label="Next property photo" onClick={(event) => { event.stopPropagation(); setActiveImageIndex((index) => (index + 1) % imageSources.length); }}><ChevronRight /></button>
        <div className="property-preview-gallery-dots" aria-label={`Photo ${activeImageIndex + 1} of ${imageSources.length}`}>{imageSources.map((source, index) => <button key={`${source}-${index}`} type="button" className={index === activeImageIndex ? 'active' : ''} aria-label={`Show photo ${index + 1}`} aria-current={index === activeImageIndex ? 'true' : undefined} onClick={(event) => { event.stopPropagation(); setActiveImageIndex(index); }} />)}</div>
      </>}
      <span className="property-preview-count"><Camera /> {Math.max(1, Number(photoCount) || 1)}+</span>
      {isNewListing && (
        <div className="property-preview-new-badge">
          <Sparkles size={12} />
          <span>NEW</span>
        </div>
      )}
      {cashback && Number(String(cashback).replace(/[^\d.]/g, '')) > 0 && (
        <div className="property-preview-cashback">
          <Gift />
          <span><strong>{isHomeFeatured ? formatExactCashback(cashback) : formatCashback(cashback)} Cashback</strong><small>{isHomeFeatured ? 'Book through Zinoo' : 'On Every Booking'}</small></span>
        </div>
      )}
    </div>
  );

  const projectNameContent = <span className="property-preview-project-name">{projectName}</span>;

  const projectInformation = (
    <>
      <h3>
        {linkFeaturedContent ? projectNameContent : projectHref ? <a className="property-preview-project-link" href={projectHref} onClick={openCanonicalLink}>{projectNameContent}</a> : projectNameContent}
        {showNameBadge && <BadgeCheck className="property-name-verified-badge" aria-label="Verified property" />}
      </h3>
      <p className="property-preview-location"><MapPin /> {location || 'Chakan, Pune'}</p>
      <div className="property-preview-legal">
        {!isHomeFeatured && <span className="legal"><Leaf /> {legalStatus}</span>}
        <span className="title"><FileCheck2 /> {titleStatus}</span>
      </div>
      <div className="property-preview-price">{!isHomeFeatured && <small>Starting from</small>}<strong>{formatPrice(startingPrice)}</strong></div>
    </>
  );

  return (
    <article
      className={`property-preview-card${isHomeFeatured ? ' property-preview-card--home-featured' : ''}${isSavedFeatured ? ' property-preview-card--saved-featured' : ''}`}
      role="button"
      tabIndex={0}
      aria-label={`View ${projectName}`}
      onClick={openCard}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openCard();
        }
      }}
    >
      {linkFeaturedContent ? <a className="property-preview-primary-link property-preview-media-link" href={projectHref} onClick={openCanonicalLink}>{media}</a> : media}

      <div className="property-preview-content">
        <div className="property-preview-copy">
      <span className="property-preview-label">{isSavedFeatured ? 'Listed by ' : 'by '}<button type="button" disabled={!onDeveloperClick} onClick={(event) => { event.stopPropagation(); onDeveloperClick?.(); }}>{developerName || 'Verified Developer'} <Check /></button></span>
          {linkFeaturedContent ? <a className="property-preview-primary-link" href={projectHref} onClick={openCanonicalLink}>{projectInformation}</a> : projectInformation}
        </div>
        <div className="property-preview-actions">
          <a href={callHref || '#'} aria-disabled={!callHref && !onCall} onClick={(event) => {
            event.stopPropagation();
            if (onCall) { event.preventDefault(); onCall(); }
          }}><Phone /> Call</a>
          <a className="whatsapp" href={whatsappHref || '#'} aria-disabled={!whatsappHref && !onWhatsApp} target={whatsappHref ? '_blank' : undefined} rel={whatsappHref ? 'noreferrer' : undefined} onClick={(event) => {
            event.stopPropagation();
            if (onWhatsApp) { event.preventDefault(); onWhatsApp(); }
          }}><MessageCircle /> WhatsApp</a>
        </div>
      </div>
    </article>
  );
}
