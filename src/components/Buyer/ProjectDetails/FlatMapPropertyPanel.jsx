import React, { useEffect, useState } from 'react';
import { Bath, Building2, CalendarDays, CarFront, Check, ChevronLeft, ChevronRight, Heart, Image as ImageIcon, Ruler, Share2, Sparkles, X } from 'lucide-react';
import { formatFlatArea, formatFlatPrice } from '../../../utils/flatListings';
import '../../flatListings.css';
import './flatMapPropertyPanel.css';

const imageUrl = (image) => typeof image === 'string' ? image : image?.url || image?.downloadURL || '';
const textValue = (value) => String(value ?? '').trim();

export default function FlatMapPropertyPanel({ listing = {}, isMobile = false, saved = false, onClose, onSave, onShare, onViewDetails, onScroll }) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const title = listing.title || listing.name || 'Flat for sale';
  const photos = [listing.primaryImage, ...(Array.isArray(listing.images) ? listing.images.map(imageUrl) : [])]
    .filter((url, index, collection) => url && collection.indexOf(url) === index);
  const location = [listing.locality, listing.city, listing.state].map(textValue).filter(Boolean).join(', ');
  const latitude = Number(listing.latitude);
  const longitude = Number(listing.longitude);
  const hasCoordinates = textValue(listing.latitude) !== '' && textValue(listing.longitude) !== ''
    && Number.isFinite(latitude) && Number.isFinite(longitude);
  const mapQuery = hasCoordinates
    ? `${latitude},${longitude}`
    : [listing.address, location].filter(Boolean).join(', ');
  const mapUrl = mapQuery ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}` : '';
  const area = formatFlatArea(listing.carpetArea, listing.carpetAreaUnit);
  const amenities = Array.isArray(listing.amenities)
    ? listing.amenities.map((amenity) => typeof amenity === 'string' ? amenity : amenity?.label || amenity?.name || '').filter(Boolean)
    : [];

  useEffect(() => setPhotoIndex(0), [listing.id]);

  const fact = (label, value, icon) => value !== null && value !== undefined && value !== '' && (
    <div key={label}><span className="flat-map-fact-icon">{icon}</span><span><small>{label}</small><strong>{value}</strong></span></div>
  );

  return <div className="buyer-side-panel-content project-panel-content flat-map-panel-content" onScroll={onScroll}>
    <div className="premium-project-details reference-property-details flat-map-property-details">
      {!isMobile && <header className="project-details-app-bar flat-map-property-app-bar">
        <h2>{title}</h2>
        <div className="premium-project-hero-actions" aria-label="Flat actions">
          <button type="button" onClick={onShare} aria-label="Share flat"><Share2 size={18} /></button>
          <button type="button" onClick={onSave} aria-label={saved ? 'Remove flat from saved' : 'Save flat'} aria-pressed={saved}><Heart size={18} fill={saved ? 'currentColor' : 'none'} /></button>
          <button type="button" onClick={onClose} aria-label="Close flat details"><X size={20} /></button>
        </div>
      </header>}

      <section className="premium-project-hero reference-hero-carousel flat-map-property-hero" aria-label="Flat photos">
        {photos.length > 0
          ? <img src={photos[Math.min(photoIndex, photos.length - 1)]} alt={`${title} photo ${photoIndex + 1}`} onError={(event) => { event.currentTarget.style.visibility = 'hidden'; }} />
          : <div className="flat-map-property-photo-empty"><Building2 size={42} /><span>Photo coming soon</span></div>}
        <div className="premium-project-hero-scrim" />
        <span className="flat-map-property-badge">{listing.listingCategory === 'new_project' ? 'New project' : 'Resale'}{listing.possessionStatus === 'ready_to_move' ? ' · Ready to move' : ''}</span>
        {photos.length > 0 && <div className="reference-gallery-count"><ImageIcon size={14} /> {photoIndex + 1}/{photos.length}</div>}
        {photos.length > 1 && <>
          <button type="button" className="flat-map-gallery-arrow previous" aria-label="Previous photo" onClick={() => setPhotoIndex((index) => (index - 1 + photos.length) % photos.length)}><ChevronLeft size={20} /></button>
          <button type="button" className="flat-map-gallery-arrow next" aria-label="Next photo" onClick={() => setPhotoIndex((index) => (index + 1) % photos.length)}><ChevronRight size={20} /></button>
        </>}
      </section>

      <div className="premium-project-body reference-project-body flat-map-property-body">
        <section className="reference-property-intro">
          <div className="reference-property-heading">
            <div>
              <div className="reference-project-name-line"><h1>{title}</h1></div>
              {mapUrl
                ? <a className="reference-location-map-action" href={mapUrl} target="_blank" rel="noopener noreferrer">
                  <span className="reference-location-map-text">{location || 'Flat location'}</span>
                  <span className="reference-location-map-label"><img className="reference-location-map-icon" src="/maps/property-location-pin.png" alt="" aria-hidden="true" /> View on Map</span>
                  <ChevronRight size={15} className="reference-location-map-chevron" aria-hidden="true" />
                </a>
                : <p><MapPin size={16} />{location || 'Location not provided'}</p>}
              <div className="reference-price-line"><strong>{formatFlatPrice(listing.price)}<small className="reference-price-area"> / {area}</small></strong></div>
              {listing.negotiable && <small className="reference-price-negotiable">(Negotiable)</small>}
            </div>
          </div>
          <div className="flat-map-property-cta">
            <button type="button" className="flat-primary-button" onClick={onViewDetails}>View full details <ChevronRight size={17} /></button>
          </div>
        </section>

        <section className="flat-map-property-section">
          <h2>Property information</h2>
          <div className="flat-detail-specs">
            {fact('Configuration', listing.bhkConfiguration?.replaceAll('_', ' ').toUpperCase(), <Building2 size={17} />)}
            {fact('Carpet area', area, <Ruler size={17} />)}
            {listing.builtUpArea && fact('Built-up area', formatFlatArea(listing.builtUpArea, listing.builtUpAreaUnit), <Ruler size={17} />)}
            {listing.floorNumber !== undefined && listing.floorNumber !== null && listing.floorNumber !== '' && fact('Floor', `${listing.floorNumber}${listing.totalFloors ? ` of ${listing.totalFloors}` : ''}`, <Building2 size={17} />)}
            {fact('Furnishing', listing.furnishingStatus?.replaceAll('_', ' '), <Sparkles size={17} />)}
            {listing.bathrooms !== null && listing.bathrooms !== undefined && fact('Bathrooms', listing.bathrooms, <Bath size={17} />)}
            {listing.balconyCount !== null && listing.balconyCount !== undefined && fact('Balconies', listing.balconyCount, <Building2 size={17} />)}
            {listing.parkingAvailable && fact('Parking', 'Available', <CarFront size={17} />)}
            {listing.propertyAgeYears !== null && listing.propertyAgeYears !== undefined && fact('Property age', `${listing.propertyAgeYears} years`, <CalendarDays size={17} />)}
            {listing.possessionStatus && fact('Possession', listing.possessionStatus.replaceAll('_', ' '), <Check size={17} />)}
          </div>
        </section>
        {listing.projectName && <section className="flat-map-property-section">
          <h2>Project details</h2>
          <dl className="flat-map-property-project-details">
            <div><dt>Project</dt><dd>{listing.projectName}</dd></div>
            {listing.developer && <div><dt>Developer</dt><dd>{listing.developer}</dd></div>}
            {listing.expectedCompletionDate && <div><dt>Expected completion</dt><dd>{listing.expectedCompletionDate}</dd></div>}
          </dl>
        </section>}
        {amenities.length > 0 && <section className="flat-map-property-section">
          <h2>Amenities</h2>
          <ul className="flat-map-property-amenities">{amenities.map((amenity) => <li key={amenity}>{amenity}</li>)}</ul>
        </section>}
        {listing.description && <section className="flat-map-property-section">
          <h2>About this flat</h2>
          <p>{listing.description}</p>
        </section>}
      </div>
    </div>
  </div>;
}
