import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ImageLightbox } from '../../PropertyMediaDocumentsManager';
import {
  Building2,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  Image as ImageIcon,
  Info,
  Layers,
  Leaf,
  Loader2,
  MapPin,
  MessageCircle,
  Sparkles,
  WalletCards
} from 'lucide-react';
import CashbackBadge from '../../CashbackBadge';
import AmenityIcon from '../../AmenityIcon';
import PropertyHighlightBadge from '../../PropertyHighlightBadge';
import PropertyBrandHero from '../../PropertyBrandHero';
import ProjectAboutEditor from '../../ProjectAboutEditor';
import BuyerDetailSection from './BuyerDetailSection';
import { getLandZoneLabel, getNaStatusLabel, getProjectLandZone, getProjectNaStatus } from '../../../utils/projectLand';
import { getPropertyGoogleMapsUrl } from '../../../utils/propertyMapLink';

const LAND_ZONE_INFO = {
  agricultural: { title: 'What is an Agricultural Zone?', description: 'An agricultural zone is land designated primarily for farming and related activities, such as growing crops and maintaining orchards.' },
  residential: { title: 'What is a Residential Zone?', description: 'A residential zone is land designated primarily for housing, such as homes and apartments. The types of homes, building heights and density allowed depend on local planning rules.' },
  commercial: { title: 'What is a Commercial Zone?', description: 'A commercial zone is land designated primarily for business activities, such as shops, offices and services. The activities permitted on a particular plot depend on local planning rules.' },
  industrial: { title: 'What is an Industrial Zone?', description: 'An industrial zone is land designated primarily for activities such as manufacturing, processing and warehousing. Permitted activities and environmental requirements depend on local rules.' }
};

const PMRDA_ZONE_REFERENCES = {
  agricultural: { section: '19.7', label: 'Agricultural Zone / No Development Zone', page: 78 },
  residential: { section: '19.1 & 19.2', label: 'Residential Zones R1 & R2', page: 71 },
  commercial: { section: '19.4', label: 'Commercial Zone', page: 75 },
  industrial: { section: '19.6', label: 'Industrial Zone', page: 75 }
};
const PMRDA_DCPR_URL = 'https://www.pmrda.gov.in/wp-content/uploads/2025/04/Final-PMRDA-DCPR-2018-.pdf';

function OverviewInfoPopup({ id, title, onClose, children, source }) {
  const popup = useRef(null);
  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    popup.current.showModal();
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);
  return createPortal(<dialog ref={popup} id={id} className="buyer-overview-info-popup" aria-labelledby={`${id}-title`} onCancel={onClose} onClose={onClose} onClick={(event) => {
    if (event.target !== event.currentTarget) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
  }}>
    <h3 id={`${id}-title`}>{title}</h3>
    <div className="buyer-overview-info-text">{children}</div>
    {source && <div className="buyer-overview-info-source"><span>Official reference</span><a href={source.url} target="_blank" rel="noopener noreferrer">{source.label}</a><small>General guidance. This property's status is provided in the listing; confirm it against official records.</small></div>}
    <button type="button" onClick={onClose}>Got it</button>
  </dialog>, document.body);
}

export default function BuyerProjectDetails({
  selectedProject,
  selectedDisplay,
  selectedGallery,
  galleryIndex,
  onGalleryIndexChange,
  projectScrollTop,
  heroPrice,
  onScroll,
  appBar,
  contactActions,
  documentsSection,
  bottomActions,
  onNeedFinancing,
  onAskAI,
  onSaveAbout,
  isAdmin = false,
  previewEditor
}) {
  const [mapActionState, setMapActionState] = useState('idle');
  const [showAgriculturalInfo, setShowAgriculturalInfo] = useState(false);
  const agriculturalInfoId = useId();
  const [showNaInfo, setShowNaInfo] = useState(false);
  const naInfoId = useId();
  const [photoViewerIndex, setPhotoViewerIndex] = useState(null);
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const suppressHeroClick = useRef(false);
  useEffect(() => { setShowNaInfo(false); setPhotoViewerIndex(null); }, [selectedProject.id]);
  useEffect(() => setShowAgriculturalInfo(false), [selectedProject.id]);
  useEffect(() => setAboutExpanded(false), [selectedProject.id]);
  const [heroDragX, setHeroDragX] = useState(0);
  const heroGestureRef = useRef(null);
  const heroVideoRefs = useRef(new Map());
  const heroImages = useMemo(() => {
    const galleryMedia = selectedGallery.filter((item) => item.downloadURL);
    const heroUrl = selectedDisplay.media.heroImage;
    if (heroUrl && !galleryMedia.some((item) => item.downloadURL === heroUrl)) {
      return [{ id: 'hero', downloadURL: heroUrl, mediaType: 'image' }, ...galleryMedia];
    }
    return galleryMedia.length ? galleryMedia : [{ id: 'fallback', downloadURL: '', mediaType: 'image' }];
  }, [selectedDisplay.media.heroImage, selectedGallery]);
  const activeHeroIndex = Math.min(galleryIndex, heroImages.length - 1);
  const viewerPhotos = heroImages.filter((image) => image.downloadURL);
  const propertyMapsUrl = getPropertyGoogleMapsUrl(selectedProject);
  useEffect(() => setMapActionState('idle'), [selectedProject.id]);
  const viewPropertyOnMap = () => {
    if (!propertyMapsUrl) return;
    setMapActionState('loading');
    try {
      const mapsWindow = window.open(propertyMapsUrl, '_blank');
      if (!mapsWindow) {
        setMapActionState('error');
        return;
      }
      mapsWindow.opener = null;
      window.setTimeout(() => setMapActionState('idle'), 800);
    } catch {
      setMapActionState('error');
    }
  };
  useEffect(() => {
    [activeHeroIndex - 1, activeHeroIndex + 1].forEach((index) => {
      const media = heroImages[index];
      if (media?.downloadURL && media.mediaType !== 'video') { const image = new Image(); image.src = media.downloadURL; }
    });
  }, [activeHeroIndex, heroImages]);
  // A slide remains mounted during the carousel transition. Pause any video
  // that has just moved off-screen so mixed photo/video carousels never play
  // more than one property's media track at a time.
  useEffect(() => {
    heroVideoRefs.current.forEach((video, index) => {
      if (index !== activeHeroIndex) video?.pause();
    });
  }, [activeHeroIndex, heroImages]);
  const finishHeroGesture = (event) => {
    const gesture = heroGestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const dragX = gesture.dragX || 0;
    suppressHeroClick.current = Boolean(gesture.direction);
    if (gesture.direction === 'horizontal' && Math.abs(dragX) > 44) {
      const nextIndex = dragX < 0
        ? Math.min(activeHeroIndex + 1, heroImages.length - 1)
        : Math.max(activeHeroIndex - 1, 0);
      onGalleryIndexChange(nextIndex);
    }
    heroGestureRef.current = null;
    setHeroDragX(0);
  };
  const overviewItems = [
    { label: 'Land Zone', value: getLandZoneLabel(selectedProject), icon: Leaf },
    { label: 'Developer', value: selectedProject.developerName || selectedProject.developer || selectedProject.sellerName || 'Not specified', icon: Building2 },
    { label: 'Installment', value: selectedProject.installmentPurchaseAvailable ? 'Available' : 'Not available', icon: WalletCards },
    { label: 'NA Status', value: getNaStatusLabel(selectedProject), icon: FileCheck2 }
  ];
  const projectType = selectedProject.propertyType || selectedProject.plotType || selectedProject.configuration;
  const projectStage = selectedProject.constructionStatus || selectedProject.developmentStage;
  const possessionDate = selectedProject.possessionDate || selectedProject.expectedPossessionDate;
  const nearbyLandmark = selectedProject.nearbyLandmark || selectedProject.landmark;
  const additionalCharges = selectedProject.additionalCharges ?? selectedProject.otherCharges;
  const reraDetails = [selectedProject.reraStatus, selectedProject.reraNumber].filter(Boolean).join(' · ');
  const nearbyFacilities = Array.isArray(selectedProject.nearbyFacilities)
    ? selectedProject.nearbyFacilities.join(', ')
    : selectedProject.nearbyFacilities;
  if (projectType) overviewItems.push({ label: 'Property type', value: projectType, icon: Building2 });
  if (projectStage) overviewItems.push({ label: 'Project stage', value: projectStage, icon: Building2 });
  if (possessionDate) overviewItems.push({ label: 'Possession', value: possessionDate, icon: FileCheck2 });
  if (nearbyLandmark) overviewItems.push({ label: 'Nearby landmark', value: nearbyLandmark, icon: MapPin });
  if (selectedProject.pricePerSqFt !== undefined && selectedProject.pricePerSqFt !== null && selectedProject.pricePerSqFt !== '') {
    const pricePerSquareFoot = Number(selectedProject.pricePerSqFt);
    overviewItems.push({ label: 'Price per sq.ft.', value: Number.isFinite(pricePerSquareFoot) ? `₹${new Intl.NumberFormat('en-IN').format(pricePerSquareFoot)}` : String(selectedProject.pricePerSqFt), icon: WalletCards });
  }
  if (additionalCharges !== undefined && additionalCharges !== null && additionalCharges !== '') overviewItems.push({ label: 'Additional charges', value: String(additionalCharges), icon: WalletCards });
  if (reraDetails) overviewItems.push({ label: 'RERA', value: reraDetails, icon: FileCheck2 });
  if (nearbyFacilities) overviewItems.push({ label: 'Nearby facilities', value: nearbyFacilities, icon: MapPin });
  const landZoneInfo = LAND_ZONE_INFO[getProjectLandZone(selectedProject)];
  const landZoneReference = PMRDA_ZONE_REFERENCES[getProjectLandZone(selectedProject)];
  const about = selectedDisplay.overview.body || selectedDisplay.basic.shortDescription;
  const needsAboutExpansion = about.length > 560;
  const aboutPreview = needsAboutExpansion && !aboutExpanded
    ? `${about.slice(0, about.lastIndexOf(' ', 560) > 0 ? about.lastIndexOf(' ', 560) : 560).trimEnd()}…`
    : about;
  const visibleAmenities = selectedDisplay.amenities.showOnDetails
    ? selectedDisplay.amenities.items.filter((item) => item.enabled)
    : [];
  return (
    <div
      className="buyer-side-panel-content project-panel-content"
      onScroll={onScroll}
      style={{ '--project-scroll': Math.min(projectScrollTop / 120, 1) }}
    >
      <div className={`premium-project-details reference-property-details ${projectScrollTop > 28 ? 'project-header-scrolled' : ''}`} key={selectedProject.id}>
          {appBar}
          <section
            className={`premium-project-hero reference-hero-carousel${!heroImages[activeHeroIndex]?.downloadURL ? ' has-brand-cover' : ''}${heroImages[activeHeroIndex]?.mediaType === 'video' ? ' has-active-video' : ''}${heroGestureRef.current?.direction === 'horizontal' ? ' is-swiping' : ''}`}
            onPointerDown={(event) => { suppressHeroClick.current = false; if (event.target.closest?.('.reference-hero-video-frame')) return; heroGestureRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, direction: null, dragX: 0 }; }}
            onPointerMove={(event) => {
              const gesture = heroGestureRef.current;
              if (!gesture || gesture.pointerId !== event.pointerId) return;
              const dx = event.clientX - gesture.startX;
              const dy = event.clientY - gesture.startY;
              if (!gesture.direction && Math.max(Math.abs(dx), Math.abs(dy)) > 8) gesture.direction = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
              if (gesture.direction !== 'horizontal') return;
              if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
              gesture.dragX = Math.max(-90, Math.min(90, dx));
              setHeroDragX(gesture.dragX);
            }}
            onPointerUp={(event) => { if (!event.target.closest?.('.reference-hero-video-frame')) finishHeroGesture(event); }}
            onPointerCancel={(event) => { if (!event.target.closest?.('.reference-hero-video-frame')) finishHeroGesture(event); }}
          >
            <div className="reference-hero-carousel-track" style={{ transform: `translate3d(calc(${-activeHeroIndex * 100}% + ${heroDragX}px), 0, 0)` }}>
              {heroImages.map((image, index) => (
                <div className="reference-hero-slide" key={image.id || image.downloadURL || index}>
                  {image.mediaType !== 'video' && image.downloadURL && <span className="reference-hero-slide-backdrop" style={{ backgroundImage: `url(${image.downloadURL})` }} aria-hidden="true" />}
                  {image.mediaType === 'video'
                    ? <div className="reference-hero-video-frame"><video ref={(node) => { if (node) heroVideoRefs.current.set(index, node); else heroVideoRefs.current.delete(index); }} className="reference-hero-video" src={image.downloadURL} controls playsInline preload={index === activeHeroIndex || index === activeHeroIndex + 1 ? 'auto' : 'none'} aria-label={`${selectedDisplay.basic.projectName} video ${index + 1}`} onPointerDown={(event) => event.stopPropagation()} onPointerMove={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()} onLoadedMetadata={(event) => { const { videoWidth, videoHeight } = event.currentTarget; if (videoWidth && videoHeight) event.currentTarget.parentElement?.style.setProperty('--video-aspect', `${videoWidth} / ${videoHeight}`); }} /></div>
                    : image.downloadURL ? <img src={image.downloadURL} alt={`${selectedDisplay.basic.projectName} photo ${index + 1}`} draggable="false" onError={(event) => { event.currentTarget.style.display = 'none'; }} /> : <PropertyBrandHero name={selectedDisplay.basic.projectName} location={selectedDisplay.basic.location} property={selectedProject} />}
                </div>
              ))}
            </div>
            <div className="premium-project-hero-scrim" />
            {heroImages[activeHeroIndex]?.downloadURL && heroImages[activeHeroIndex]?.mediaType !== 'video' && <button type="button" className="buyer-hero-photo-open" aria-label="Open property photos" onClick={() => {
              if (suppressHeroClick.current) { suppressHeroClick.current = false; return; }
              setPhotoViewerIndex(viewerPhotos.indexOf(heroImages[activeHeroIndex]));
            }} />}
            {heroImages.length > 1 && <>
              <button
                type="button"
                className="reference-hero-gallery-arrow previous"
                aria-label="Previous property photo"
                onPointerDown={(event) => event.stopPropagation()}
                onPointerUp={(event) => event.stopPropagation()}
                onClick={(event) => { event.stopPropagation(); onGalleryIndexChange((activeHeroIndex - 1 + heroImages.length) % heroImages.length); }}
              ><ChevronLeft aria-hidden="true" /></button>
              <button
                type="button"
                className="reference-hero-gallery-arrow next"
                aria-label="Next property photo"
                onPointerDown={(event) => event.stopPropagation()}
                onPointerUp={(event) => event.stopPropagation()}
                onClick={(event) => { event.stopPropagation(); onGalleryIndexChange((activeHeroIndex + 1) % heroImages.length); }}
              ><ChevronRight aria-hidden="true" /></button>
            </>}
            <PropertyHighlightBadge badgeType={selectedProject?.highlightBadge || selectedDisplay?.highlightBadge} isHero />
            {heroImages[activeHeroIndex]?.downloadURL && <div className="reference-gallery-count"><ImageIcon size={14} /> {activeHeroIndex + 1}/{heroImages.length}</div>}
            {previewEditor?.editing && <div className="preview-gallery-controls"><label title="Add photo"><ImageIcon size={15} /><input type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (file) previewEditor.addMedia(file, 'gallery'); event.target.value = ''; }} /></label><label title="Add video"><span>+</span><input type="file" hidden accept="video/mp4,video/webm" onChange={(event) => { const file = event.target.files?.[0]; if (file) previewEditor.addMedia(file, 'video'); event.target.value = ''; }} /></label>{previewEditor.removeMedia && <button type="button" title="Remove current media" onClick={() => previewEditor.removeMedia(activeHeroIndex)} aria-label="Remove current media">×</button>}</div>}
            {heroImages.length > 1 && (
              <div className="reference-gallery-pagination" aria-label={`Photo ${activeHeroIndex + 1} of ${heroImages.length}`}>
                {heroImages.map((image, index) => (
                  <button
                    type="button"
                    key={image.id || image.downloadURL || index}
                    className={index === activeHeroIndex ? 'is-active' : ''}
                    onClick={() => onGalleryIndexChange(index)}
                    aria-label={`Show photo ${index + 1}`}
                    aria-current={index === activeHeroIndex ? 'true' : undefined}
                  />
                ))}
              </div>
            )}
          </section>

          <div className="premium-project-body reference-project-body">
            <section className="reference-property-intro">
              <div className="reference-property-heading">
                <div>
                  <div className="reference-project-name-line">
                    {previewEditor?.editing ? <input className="preview-inline-input preview-project-title" aria-label="Project name" value={selectedProject.name || ''} onChange={(event) => previewEditor.setField('name', event.target.value)} /> : <h1>{selectedDisplay.basic.projectName}</h1>}
                    {selectedDisplay.verified.showNameBadge && <BadgeCheck className="property-name-verified-badge" aria-label="Verified property" />}
                  </div>
                  {previewEditor?.editing ? (
                    <p><MapPin size={15} /> <input className="preview-inline-input" aria-label="Project location" value={previewEditor.locationValue} onChange={(event) => previewEditor.setLocation(event.target.value)} /></p>
                  ) : propertyMapsUrl ? (
                    <>
                      <button
                        type="button"
                        className="reference-location-map-action"
                        onClick={viewPropertyOnMap}
                        aria-label={`View ${selectedDisplay.basic.location || 'property'} on Google Maps`}
                        aria-busy={mapActionState === 'loading'}
                      >
                        <span className="reference-location-map-text">{selectedDisplay.basic.location || 'Property location'}</span>
                        <span className="reference-location-map-label">
                          {mapActionState === 'loading'
                            ? <><Loader2 size={14} className="spin" /> Opening Maps…</>
                            : <><img className="reference-location-map-icon" src="/maps/property-location-pin.png" alt="" aria-hidden="true" /> View on Map</>}
                        </span>
                        {mapActionState !== 'loading' && <ChevronRight size={15} className="reference-location-map-chevron" aria-hidden="true" />}
                      </button>
                      {mapActionState === 'error' && <span className="reference-location-map-message" role="status" aria-live="polite">Couldn’t open Google Maps. Tap the location to try again.</span>}
                    </>
                  ) : (
                    <p className="reference-location-unavailable" role="status"><MapPin size={16} aria-hidden="true" /><span>Location unavailable</span></p>
                  )}
                  <div className="reference-price-line">
                    {previewEditor?.editing ? <span className="preview-price-editor"><span>₹</span><input type="number" min="0" aria-label="Starting price" value={selectedProject.startingPrice ?? ''} onChange={(event) => previewEditor.setField('startingPrice', event.target.value, { priceFrom: event.target.value })} /><small>starting from</small></span> : <strong>{heroPrice}<small className="reference-price-area"> / 900 sqft</small></strong>}
                    {previewEditor?.editing && <span className="preview-cashback-editor"><input type="number" min="0" aria-label="Cashback per guntha" value={selectedProject.cashbackPerGuntha ?? selectedProject.cashbackAmount ?? ''} onChange={(event) => previewEditor.setField('cashbackPerGuntha', event.target.value, { cashbackAmount: event.target.value })} /><small>cashback</small></span>}
                    {selectedDisplay.cashback.enabled && selectedDisplay.cashback.showOnDetails && <CashbackBadge amount={selectedDisplay.cashback.amount} label={selectedDisplay.cashback.label} color={selectedDisplay.cashback.badgeColor} />}
                  </div>
                  {!previewEditor?.editing && <small className="reference-price-negotiable">(Negotiable)</small>}
                </div>
              </div>
              {contactActions}
            </section>

            <BuyerDetailSection title="Overview" icon={Layers} className="google-project-overview" key={`overview-${selectedProject.id}`}>
              <dl className="buyer-overview-rows">
                {overviewItems.map(({ label, value, icon: Icon }) => (
                  <div className="buyer-overview-row" key={label}>
                    <dt><Icon size={18} strokeWidth={1.7} aria-hidden="true" /><span>{label === 'Installment' && !previewEditor?.editing ? 'Financing' : label}</span></dt>
                    <dd>
                      {previewEditor?.editing
                        ? previewEditor.overviewControl(label, value)
                        : label === 'Installment'
                          ? <button type="button" className="buyer-overview-financing" onClick={onNeedFinancing}>Need Financing</button>
                          : label === 'Land Zone' && landZoneInfo
                            ? <button type="button" className="buyer-agricultural-zone-link" aria-expanded={showAgriculturalInfo} aria-controls={agriculturalInfoId} onClick={() => setShowAgriculturalInfo((visible) => !visible)}>{value}<Info size={14} aria-hidden="true" /></button>
                            : label === 'NA Status'
                              ? <button type="button" className={`buyer-agricultural-zone-link${getProjectNaStatus(selectedProject) === 'na_approved' ? ' buyer-na-approved-badge' : ''}`} aria-expanded={showNaInfo} aria-controls={naInfoId} onClick={() => setShowNaInfo((visible) => !visible)}>{value}<Info size={14} aria-hidden="true" /></button>
                              : value}
                    </dd>
                  </div>
                ))}
                {previewEditor?.editing && <>
                  <div className="buyer-overview-row">
                    <dt><WalletCards size={18} aria-hidden="true" /><span>Bank Loan</span></dt>
                    <dd><label className="preview-toggle"><input type="checkbox" checked={Boolean(selectedProject.bankLoan)} onChange={(event) => previewEditor.setField('bankLoan', event.target.checked)} /> Bank loan</label></dd>
                  </div>
                </>}
              </dl>
              {showAgriculturalInfo && landZoneInfo && !previewEditor?.editing && <OverviewInfoPopup id={agriculturalInfoId} title={landZoneInfo.title} onClose={() => setShowAgriculturalInfo(false)} source={{ label: `PMRDA · DCPR 2018, Section ${landZoneReference.section} — ${landZoneReference.label}`, url: `${PMRDA_DCPR_URL}#page=${landZoneReference.page}` }}>
                <p>{landZoneInfo.description}</p>
                <p>Allowed uses depend on local planning rules. Check the project's land records, NA status and permissions with the local authority before planning a home or other development.</p>
              </OverviewInfoPopup>}
              {showNaInfo && !previewEditor?.editing && <OverviewInfoPopup id={naInfoId} title="What is NA Status?" onClose={() => setShowNaInfo(false)} source={{ label: 'PMRDA · Development Permission Department — regulations and government updates', url: 'https://www.pmrda.gov.in/en/development-permission' }}>
                <p>NA stands for Non-Agricultural. It describes the land's recorded status for uses other than farming, such as residential or commercial use.</p>
                <p><b>NA Approved:</b> The listing records the land as approved for non-agricultural use. Confirm the permitted use in the property's documents.</p>
                <p><b>Non NA:</b> The listing does not record NA approval. This alone does not establish whether development is allowed.</p>
                <p>Land-use status and building approval are separate. Check current local planning rules and property documents for the intended use.</p>
              </OverviewInfoPopup>}
            </BuyerDetailSection>

            {documentsSection}

            <BuyerDetailSection title="Amenities" icon={Sparkles} className="reference-amenities-section" key={`amenities-${selectedProject.id}`}>
              {visibleAmenities.length > 0 || previewEditor?.editing ? <div className="google-amenity-chips">{visibleAmenities.map((item) => previewEditor?.editing ? <label className="preview-amenity-chip" key={item.id}><input type="checkbox" checked onChange={() => previewEditor.toggleAmenity(item.title)} /><AmenityIcon name={item.title} size={16} /> {item.title}</label> : <span key={item.id}><AmenityIcon name={item.title} size={16} /> {item.title}</span>)}{previewEditor?.editing && previewEditor.availableAmenities.map((name) => <label className="preview-amenity-chip" key={name}><input type="checkbox" onChange={() => previewEditor.toggleAmenity(name)} /> <AmenityIcon name={name} size={16} /> {name}</label>)}</div>
                : <p className="buyer-detail-empty">No amenities listed yet. Contact us on WhatsApp for details.</p>}
            </BuyerDetailSection>

            {(about || isAdmin) && (
              <BuyerDetailSection title="About" icon={Info} className="google-project-about" key={`about-${selectedProject.id}`}>
                {previewEditor?.editing ? (
                  <textarea
                    className="preview-inline-textarea"
                    aria-label="About project"
                    value={selectedProject.description || ''}
                    onChange={(event) => previewEditor.setField('description', event.target.value)}
                  />
                ) : (
                  about
                    ? <p className="buyer-project-about-text">{aboutPreview}</p>
                    : <p className="buyer-detail-empty">This project does not have an About description yet.</p>
                )}
                {!previewEditor?.editing && needsAboutExpansion && <button type="button" className="buyer-project-about-more" aria-expanded={aboutExpanded} onClick={() => setAboutExpanded((expanded) => !expanded)}>{aboutExpanded ? 'Read less' : 'Read more'}</button>}
                {isAdmin && onSaveAbout && !previewEditor?.editing && <ProjectAboutEditor description={selectedProject.description || about} onSave={onSaveAbout} />}
                {!previewEditor?.editing && <button type="button" className="buyer-project-ask-ai" onClick={onAskAI}>
                  <Sparkles size={16} aria-hidden="true" /> Ask AI
                </button>}
              </BuyerDetailSection>
            )}

          </div>
          {!previewEditor?.editing && <footer className="property-terms-footer">
            <a href="/terms-and-conditions.html">Terms &amp; Conditions</a>
          </footer>}
        </div>
      {bottomActions}
      {photoViewerIndex !== null && createPortal(<ImageLightbox images={viewerPhotos} initialIndex={photoViewerIndex} title={selectedDisplay.basic.projectName} subtitle={selectedDisplay.basic.location} onClose={() => setPhotoViewerIndex(null)} />, document.body)}
    </div>
  );
}

