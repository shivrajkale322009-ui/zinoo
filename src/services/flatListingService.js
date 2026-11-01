import {
  addDoc,
  collection,
  deleteField,
  doc,
  getDoc,
  serverTimestamp,
  updateDoc
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { httpsCallable } from 'firebase/functions';
import { and, execute, field } from 'firebase/firestore/pipelines';
import { db, functions, storage } from '../firebaseConfig';
import { normalizeFlatListing, paginateFlatListingRows, serializeFlatListing, validateFlatListing } from '../utils/flatListings';

const MAX_PAGE_SIZE = 36;
const safeCount = (value, fallback, max) => {
  const count = Number(value);
  return Number.isInteger(count) && count >= 1 ? Math.min(count, max) : fallback;
};

export function createFlatListingId() {
  return doc(collection(db, 'flatListings')).id;
}

const mapPipelineResult = (result) => normalizeFlatListing({ id: result.id, ...result.data() });

export async function loadFlatListingPage({
  audience = 'public',
  actorId = '',
  ownerId = '',
  status = '',
  filters = {},
  sort = 'recent',
  offset = 0,
  pageSize = 12
} = {}) {
  const predicates = [
    field('propertyType').equal('flat'),
    field('transactionType').equal('buy')
  ];

  if (audience === 'public') predicates.push(field('status').equal('active'));
  else if (audience === 'seller') {
    if (!actorId || ownerId && ownerId !== actorId) throw new Error('A seller can only view their own flat listings.');
    predicates.push(field('ownerId').equal(actorId));
  } else if (audience === 'admin') {
    if (ownerId) predicates.push(field('ownerId').equal(ownerId));
  } else throw new Error('Unsupported flat listing view.');

  if (status) predicates.push(field('status').equal(status));
  if (filters.listingCategory) predicates.push(field('listingCategory').equal(filters.listingCategory));
  if (filters.city) predicates.push(field('location.cityKey').equal(String(filters.city).trim().toLocaleLowerCase('en-IN')));
  if (filters.locality) predicates.push(field('location.localityKey').equal(String(filters.locality).trim().toLocaleLowerCase('en-IN')));
  if (filters.bhkConfiguration) predicates.push(field('specifications.bhkConfiguration').equal(filters.bhkConfiguration));
  if (filters.furnishingStatus) predicates.push(field('specifications.furnishingStatus').equal(filters.furnishingStatus));
  if (filters.possessionStatus) predicates.push(field('specifications.possessionStatus').equal(filters.possessionStatus));

  const minPrice = Number(filters.minPrice);
  const maxPrice = Number(filters.maxPrice);
  if (Number.isFinite(minPrice) && minPrice > 0) predicates.push(field('price').greaterThanOrEqual(minPrice));
  if (Number.isFinite(maxPrice) && maxPrice > 0) predicates.push(field('price').lessThanOrEqual(maxPrice));
  const minArea = Number(filters.minCarpetAreaSqFt);
  const maxArea = Number(filters.maxCarpetAreaSqFt);
  if (Number.isFinite(minArea) && minArea > 0) predicates.push(field('specifications.carpetAreaSqFt').greaterThanOrEqual(minArea));
  if (Number.isFinite(maxArea) && maxArea > 0) predicates.push(field('specifications.carpetAreaSqFt').lessThanOrEqual(maxArea));

  const order = sort === 'price_asc'
    ? field('price').ascending()
    : sort === 'price_desc'
      ? field('price').descending()
      : field('createdAt').descending();
  const requestedPageSize = safeCount(pageSize, 12, MAX_PAGE_SIZE);
  const requestedOffset = safeCount(offset, 0, 50000);
  const snapshot = await execute(db.pipeline()
    .collection('flatListings')
    .where(and(...predicates))
    .sort(order)
    .offset(requestedOffset)
    .limit(requestedPageSize + 1));
  const results = snapshot.results.map(mapPipelineResult);
  return paginateFlatListingRows(results, requestedPageSize, requestedOffset);
}

export async function getFlatListing(listingId) {
  if (!listingId || typeof listingId !== 'string') return null;
  const snapshot = await getDoc(doc(db, 'flatListings', listingId));
  return snapshot.exists() ? normalizeFlatListing({ id: snapshot.id, ...snapshot.data() }) : null;
}

const isSvgImage = (file) => file?.type === 'image/svg+xml' || /\.svg$/i.test(file?.name || '');

async function rasterizeSvgImage(file) {
  if (typeof DOMParser === 'undefined' || typeof createImageBitmap !== 'function') {
    throw new Error('SVG conversion is not available in this browser. Save the image as PNG or WebP and try again.');
  }

  const svgDocument = new DOMParser().parseFromString(await file.text(), 'image/svg+xml');
  const svg = svgDocument.documentElement;
  if (svg?.localName !== 'svg' || svgDocument.querySelector('parsererror')) {
    throw new Error('This SVG file is invalid. Save it as PNG or WebP and try again.');
  }

  svgDocument.querySelectorAll('script, foreignObject, iframe, object, embed, image, animate, animateMotion, animateTransform, set, audio, video, link').forEach((node) => node.remove());
  const unsafeCss = /@import\b|@font-face\b|expression\s*\(|url\(\s*(['"]?)(?!#)/i;
  for (const styleElement of svgDocument.querySelectorAll('style')) {
    if (unsafeCss.test(styleElement.textContent || '')) styleElement.remove();
  }
  for (const node of [svg, ...svg.querySelectorAll('*')]) {
    for (const attribute of [...node.attributes]) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim();
      const isHref = name === 'href' || name.endsWith(':href');
      if (name.startsWith('on') || name === 'src' || name === 'xml:base' || (isHref && !value.startsWith('#'))) {
        node.removeAttribute(attribute.name);
      } else if (name === 'style' && unsafeCss.test(value)) {
        node.removeAttribute(attribute.name);
      }
    }
  }
  for (const node of [...svgDocument.childNodes]) {
    if (node.nodeType === 7) node.remove();
  }

  const svgBlob = new Blob([new XMLSerializer().serializeToString(svgDocument)], { type: 'image/svg+xml' });
  const bitmap = await createImageBitmap(svgBlob);
  try {
    const maxSide = 4096;
    const maxPixels = 16_000_000;
    const scale = Math.min(1, maxSide / bitmap.width, maxSide / bitmap.height, Math.sqrt(maxPixels / (bitmap.width * bitmap.height)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(bitmap.width * scale));
    canvas.height = Math.max(1, Math.floor(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This SVG could not be converted. Save it as PNG or WebP and try again.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
    if (!blob || blob.type !== 'image/webp') throw new Error('This SVG could not be converted. Save it as PNG or WebP and try again.');
    if (blob.size > 10 * 1024 * 1024) throw new Error('The converted image is over 10 MB. Use a smaller image and try again.');

    const webpName = file.name.replace(/\.svg$/i, '').replace(/\.[^.]+$/, '') || 'flat-image';
    return new File([blob], `${webpName}.webp`, { type: 'image/webp', lastModified: file.lastModified });
  } finally {
    bitmap.close();
  }
}

export async function uploadFlatListingImage({ file, listingId, uploaderId, ownerId = uploaderId, uploadedByRole = 'seller', onProgress = () => {} }) {
  if (!file || !listingId || !uploaderId) throw new Error('Choose an image and sign in before uploading.');
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  const maximumSize = 10 * 1024 * 1024;
  if ((!allowedTypes.includes(file.type) && !isSvgImage(file)) || file.size <= 0 || file.size > maximumSize) {
    throw new Error('Flat images must be JPG, PNG, WebP, or SVG and 10 MB or smaller.');
  }

  const uploadFile = isSvgImage(file) ? await rasterizeSvgImage(file) : file;
  const fileName = uploadFile.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 180) || 'flat-image';
  const assetId = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const storagePath = `flat-listings/${uploaderId}/${listingId}/${assetId}-${fileName}`;
  await httpsCallable(functions, 'ensureFlatListingStorageAccess')({ listingOwnerId: ownerId });
  const uploadRef = ref(storage, storagePath);
  const task = uploadBytesResumable(uploadRef, uploadFile, {
    contentType: uploadFile.type,
    customMetadata: {
      ownerId: uploaderId,
      listingOwnerId: ownerId,
      listingId,
      uploadedBy: uploaderId,
      uploadedByRole,
      mediaRole: 'flat-image'
    }
  });

  await new Promise((resolve, reject) => {
    task.on('state_changed', (snapshot) => {
      onProgress(snapshot.totalBytes ? snapshot.bytesTransferred / snapshot.totalBytes * 100 : 0);
    }, reject, resolve);
  });

  return {
    url: await getDownloadURL(task.snapshot.ref),
    storagePath,
    uploadedById: uploaderId,
    fileName: uploadFile.name.slice(0, 180),
    contentType: uploadFile.type,
    size: uploadFile.size
  };
}

export async function removeFlatListingImage(storagePath) {
  if (!storagePath || typeof storagePath !== 'string' || !storagePath.startsWith('flat-listings/')) return;
  await deleteObject(ref(storage, storagePath));
}

export async function createFlatListing({ values, listingId, ownerId, actorId, isAdmin = false }) {
  if (!ownerId || !actorId) throw new Error('Sign in again before saving this listing.');
  if (!isAdmin && ownerId !== actorId) throw new Error('You can only create a listing for your own account.');
  const errors = validateFlatListing(values);
  if (Object.keys(errors).length) {
    const error = new Error('Review the highlighted flat listing fields.');
    error.validationErrors = errors;
    throw error;
  }

  const target = listingId ? doc(db, 'flatListings', listingId) : doc(collection(db, 'flatListings'));
  await httpsCallable(functions, 'createFlatListing')({
    listingId: target.id,
    ownerId,
    listingData: serializeFlatListing(values)
  });
  return normalizeFlatListing({ id: target.id, ...values, ownerId, createdBy: actorId, status: 'pending' });
}

export async function updateFlatListing({ listingId, values, actorId, isAdmin = false }) {
  if (!listingId || !actorId) throw new Error('Sign in again before updating this listing.');
  const errors = validateFlatListing(values);
  if (Object.keys(errors).length) {
    const error = new Error('Review the highlighted flat listing fields.');
    error.validationErrors = errors;
    throw error;
  }
  const reference = doc(db, 'flatListings', listingId);
  const existingSnapshot = await getDoc(reference);
  if (!existingSnapshot.exists()) throw new Error('This flat listing is no longer available to edit.');
  const normalized = serializeFlatListing(values);
  const changes = {
    ...normalized,
    ...(isAdmin ? {} : { status: 'pending' }),
    updatedAt: serverTimestamp()
  };
  await updateDoc(reference, changes);
  const keptPaths = new Set(normalized.images.map((image) => image.storagePath));
  const removedPaths = normalizeFlatListing(existingSnapshot.data()).images
    .map((image) => image.storagePath)
    .filter((path) => path && !keptPaths.has(path));
  await Promise.allSettled(removedPaths.map((path) => removeFlatListingImage(path)));
  return normalizeFlatListing({ id: listingId, ...existingSnapshot.data(), ...changes });
}

export async function reviewFlatListing({ listingId, decision, reason = '', reviewerId }) {
  if (!listingId || !reviewerId || !['active', 'rejected', 'inactive', 'sold'].includes(decision)
    || decision === 'rejected' && !String(reason).trim()) {
    throw new Error('Choose a valid review action.');
  }
  await updateDoc(doc(db, 'flatListings', listingId), {
    status: decision,
    reviewNote: decision === 'rejected' ? String(reason).trim().slice(0, 1000) : deleteField(),
    reviewedBy: reviewerId,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return { id: listingId, status: decision };
}

