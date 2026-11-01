import PropertyPreviewCard from './PropertyPreviewCard';
import { getProjectPublicPath } from '../utils/projectPublicUrl';

const mediaUrl = (media) => typeof media === 'string' ? media : media?.downloadURL || media?.url || '';

const isLikelyLayoutImage = (media) => {
  const details = typeof media === 'string'
    ? media
    : [media?.storagePath, media?.fileName, media?.name, media?.alt, media?.title, mediaUrl(media)].filter(Boolean).join(' ');
  let decodedDetails = details;
  try {
    decodedDetails = decodeURIComponent(details);
  } catch {
    // Keep the original source text when a URL contains malformed escapes.
  }
  return /(?:layout|master.?plan|plot.?plan|site.?plan|blueprint|survey|site.?map|location.?map)/i.test(decodedDetails);
};

export default function PropertyCard({ project, display, variant, onViewDetails, onDeveloperSelect, onFavouriteToggle }) {
  const isHomeFeatured = variant === 'home-featured';
  const projectMedia = [
    ...(Array.isArray(project.media) ? project.media : []),
    ...(Array.isArray(project.galleryImages) ? project.galleryImages : []),
    ...(Array.isArray(project.images) ? project.images : []),
    ...(Array.isArray(project.gallery) ? project.gallery : []),
    ...(Array.isArray(display.media?.gallery) ? display.media.gallery : [])
  ].filter((media) => media?.mediaType !== 'video' && !String(media?.mimeType || '').startsWith('video/'));
  const candidateImages = [display.media?.heroImage, ...projectMedia]
    .filter((media) => mediaUrl(media) && !isLikelyLayoutImage(media));
  const homeCardImage = isHomeFeatured ? mediaUrl(candidateImages[0]) : display.media.heroImage;
  const homeCardGallery = isHomeFeatured
    ? projectMedia.filter((media) => mediaUrl(media) && !isLikelyLayoutImage(media))
    : display.media.gallery;
  const sellerId = project.ownerId || project.sellerUid || project.sellerId;
  const developerName = project.developerName || project.developer || 'Verified Developer';
  return (
    <PropertyPreviewCard
      variant={variant}
      propertyId={project.id}
      projectHref={getProjectPublicPath(project)}
      image={homeCardImage}
      images={homeCardGallery}
      propertyType={project.propertyType || project.plotType || project.landType || project.configuration || 'Property'}
      projectName={display.basic.shortTitle || display.basic.projectName}
      location={display.basic.location}
      startingPrice={display.pricing.startingPrice}
      cashback={display.cashback.enabled ? display.cashback.amount : 0}
      showNameBadge={display.verified.showNameBadge}
      photoCount={Math.max(1, display.media?.gallery?.length || project.images?.length || 1)}
      legalStatus={project.landZoneLabel || 'Non-Agriculture Zone'}
      titleStatus={project.titleStatus || 'Clear Title'}
      developerName={developerName}
      onDeveloperClick={sellerId ? () => onDeveloperSelect?.({ sellerId, developerName }) : undefined}
      isFavorite={variant === 'saved-featured'}
      onFavouriteToggle={onFavouriteToggle}
      callNumber={display.actions.callNumber}
      whatsappNumber={project.whatsappNumber}
      onClick={() => onViewDetails(project)}
      createdAt={project.createdAt}
    />
  );
}
