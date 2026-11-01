import { normalizeAmenityNames } from './projectAmenities.js';
import { normalizeProjectDocuments } from './projectDocuments.js';
const DOCUMENT_TARGET = 4;
const PHOTO_TARGET = 4;
const ABOUT_WORD_TARGET = 50;

const photoUrl = (photo) => typeof photo === 'string'
  ? photo.trim()
  : String(photo?.downloadURL || photo?.url || photo?.imageUrl || '').trim();

const scoreBand = (score) => score >= 85 ? 'strong' : score >= 65 ? 'fair' : 'attention';

export function getPropertyHealthScore(property = {}) {
  const amenities = normalizeAmenityNames(property.amenities);
  const amenityPoints = amenities.length ? 30 : 0;
  const amenityIssues = [];

  if (!amenities.length) amenityIssues.push('Add the property amenities.');

  const rawDocuments = normalizeProjectDocuments(property);
  const documents = [...new Map(rawDocuments.map((document, index) => [
    document.id || document.storagePath || document.url || `${document.type}-${document.fileName || index}`,
    document
  ])).values()];
  const documentCount = documents.length;
  const requiredDocumentPoints = Math.min(documentCount, DOCUMENT_TARGET) / DOCUMENT_TARGET * 30;
  const documentIssues = [];
  if (documentCount < DOCUMENT_TARGET) {
    const remaining = DOCUMENT_TARGET - documentCount;
    documentIssues.push(`Add ${remaining} more ${remaining === 1 ? 'document' : 'documents'} to reach the ${DOCUMENT_TARGET}-document target.`);
  }

  const aboutWordCount = String(property.description || '').trim().split(/\s+/).filter(Boolean).length;
  const aboutPoints = Math.min(aboutWordCount, ABOUT_WORD_TARGET) / ABOUT_WORD_TARGET * 20;
  const aboutIssues = aboutWordCount < ABOUT_WORD_TARGET
    ? [`Add ${ABOUT_WORD_TARGET - aboutWordCount} more ${ABOUT_WORD_TARGET - aboutWordCount === 1 ? 'word' : 'words'} to About Project for full points.`]
    : [];

  const photoSources = Array.isArray(property.media)
    ? property.media
    : [
        ...(Array.isArray(property.galleryImages) ? property.galleryImages : []),
        ...(Array.isArray(property.images) ? property.images : []),
        ...(Array.isArray(property.gallery) ? property.gallery : []),
        ...(Array.isArray(property.display?.media?.gallery) ? property.display.media.gallery : []),
        property.thumbnailUrl || property.thumbnail,
        property.heroImage
      ];
  const photos = [...new Set(photoSources.map(photoUrl).filter(Boolean))];
  const photoCount = photos.length;
  const photoPoints = Math.min(photoCount, PHOTO_TARGET) / PHOTO_TARGET * 20;
  const photoIssues = photoCount < PHOTO_TARGET
    ? [`Add ${PHOTO_TARGET - photoCount} more ${PHOTO_TARGET - photoCount === 1 ? 'photo' : 'photos'} to reach the ${PHOTO_TARGET}-photo target.`]
    : [];

  const categories = [
    { id: 'amenities', label: 'Amenities', score: amenityPoints, outOf: 30, issues: amenityIssues },
    { id: 'documents', label: 'Documents added', score: Math.round(requiredDocumentPoints), outOf: 30, detail: `${Math.min(documentCount, DOCUMENT_TARGET)} of ${DOCUMENT_TARGET} target`, issues: documentIssues.filter((message) => message.startsWith('Add')) },
    { id: 'about', label: 'About information', score: Math.round(aboutPoints), outOf: 20, detail: `${Math.min(aboutWordCount, ABOUT_WORD_TARGET)} of ${ABOUT_WORD_TARGET} words`, issues: aboutIssues },
    { id: 'photos', label: 'Photos uploaded', score: Math.round(photoPoints), outOf: 20, detail: `${Math.min(photoCount, PHOTO_TARGET)} of ${PHOTO_TARGET} target`, issues: photoIssues }
  ];
  const score = Math.max(0, Math.min(100, categories.reduce((total, category) => total + category.score, 0)));
  const issues = [...new Set(categories.flatMap((category) => category.issues))];

  return { score, band: scoreBand(score), categories, issues, amenityCount: amenities.length, documentCount, aboutWordCount, photoCount };
}
