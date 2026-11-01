export const FLAT_LISTING_CATEGORIES = Object.freeze({
  RESALE: 'resale',
  NEW_PROJECT: 'new_project'
});

export const FLAT_BHK_OPTIONS = Object.freeze([
  'studio', '1bhk', '2bhk', '3bhk', '4bhk', '5bhk', '6bhk_plus'
]);

export const FLAT_AREA_UNITS = Object.freeze({
  SQ_FT: 'sq_ft',
  SQ_M: 'sq_m'
});

export const FLAT_FURNISHING_OPTIONS = Object.freeze([
  'unfurnished', 'semi_furnished', 'furnished'
]);

export const FLAT_POSSESSION_OPTIONS = Object.freeze([
  'ready_to_move', 'under_construction'
]);

export const FLAT_LISTING_STATUSES = Object.freeze([
  'draft', 'pending', 'approved', 'active', 'inactive', 'sold', 'rejected'
]);

export const FLAT_PAGE_SIZE = 12;
export const FLAT_MAX_IMAGES = 12;
export const FLAT_MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const FLAT_AMENITY_OPTIONS = [
  'Lift', 'Security', 'Gym', 'Swimming Pool', 'Power Backup', 'Parking',
  "Children's Play Area", 'CCTV', 'Fire Safety', 'Water Supply', 'Clubhouse',
  'Intercom', 'Garden', 'Jogging Track', 'Visitor Parking', 'Rainwater Harvesting'
];
export const FLAT_ALLOWED_IMAGE_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);

const AREA_SQ_FT_PER_SQ_M = 10.7639104167;
const numberOrNull = (value) => value === '' || value === null || value === undefined ? null : Number(value);
const isFiniteBetween = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const normalizedText = (value) => String(value ?? '').trim();
const normalizedKey = (value) => normalizedText(value).toLocaleLowerCase('en-IN');
const filterNumber = (value) => value === '' || value === null || value === undefined ? null : Number(value);
const isCalendarDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
};

export function isValidFlatCoordinates(latitude, longitude) {
  const hasLatitude = latitude !== null && latitude !== undefined && latitude !== '';
  const hasLongitude = longitude !== null && longitude !== undefined && longitude !== '';
  if (!hasLatitude && !hasLongitude) return true;
  if (!hasLatitude || !hasLongitude) return false;
  const lat = Number(latitude);
  const lng = Number(longitude);
  return isFiniteBetween(lat, -90, 90) && isFiniteBetween(lng, -180, 180);
}

export function validateFlatListing(input = {}) {
  const errors = {};
  const category = input.listingCategory;
  const price = numberOrNull(input.price);
  const carpetArea = numberOrNull(input.carpetArea);
  const builtUpArea = numberOrNull(input.builtUpArea);
  const floorNumber = numberOrNull(input.floorNumber);
  const totalFloors = numberOrNull(input.totalFloors);
  const bathrooms = numberOrNull(input.bathrooms);
  const balconyCount = numberOrNull(input.balconyCount);
  const propertyAgeYears = numberOrNull(input.propertyAgeYears);
  const images = Array.isArray(input.images) ? input.images : [];

  if (!Object.values(FLAT_LISTING_CATEGORIES).includes(category)) errors.listingCategory = 'Choose resale or new project.';
  if (normalizedText(input.title).length < 5 || normalizedText(input.title).length > 120) errors.title = 'Enter a title between 5 and 120 characters.';
  if (!isFiniteBetween(price, 1, 100000000000)) errors.price = 'Enter a purchase price greater than zero.';
  if (!FLAT_BHK_OPTIONS.includes(input.bhkConfiguration)) errors.bhkConfiguration = 'Choose a BHK or studio configuration.';
  if (!isFiniteBetween(carpetArea, 1, 200000)) errors.carpetArea = 'Enter a valid carpet area.';
  if (!Object.values(FLAT_AREA_UNITS).includes(input.carpetAreaUnit)) errors.carpetAreaUnit = 'Choose a carpet-area unit.';

  if (normalizedText(input.address).length < 3 || normalizedText(input.address).length > 300) errors.address = 'Enter the property address (up to 300 characters).';
  if (normalizedText(input.locality).length < 2 || normalizedText(input.locality).length > 120) errors.locality = 'Enter a locality.';
  if (normalizedText(input.city).length < 2 || normalizedText(input.city).length > 100) errors.city = 'Enter a city.';
  if (normalizedText(input.state).length < 2 || normalizedText(input.state).length > 100) errors.state = 'Enter a state.';
  if (!isValidFlatCoordinates(input.latitude, input.longitude)) errors.coordinates = 'Choose a valid location on the map.';

  if (input.builtUpArea !== '' && input.builtUpArea !== null && input.builtUpArea !== undefined
    && !isFiniteBetween(builtUpArea, 1, 300000)) errors.builtUpArea = 'Built-up area must be a positive number.';
  if (input.floorNumber !== '' && input.floorNumber !== null && input.floorNumber !== undefined
    && (!Number.isInteger(floorNumber) || floorNumber < -5 || floorNumber > 200)) errors.floorNumber = 'Enter a valid floor number.';
  if (input.totalFloors !== '' && input.totalFloors !== null && input.totalFloors !== undefined
    && (!Number.isInteger(totalFloors) || totalFloors < 1 || totalFloors > 200)) errors.totalFloors = 'Enter the total number of floors.';
  if (Number.isInteger(floorNumber) && Number.isInteger(totalFloors) && floorNumber > totalFloors) errors.floorNumber = 'Floor number cannot exceed total floors.';
  if (input.bathrooms !== '' && input.bathrooms !== null && input.bathrooms !== undefined
    && (!Number.isInteger(bathrooms) || bathrooms < 0 || bathrooms > 20)) errors.bathrooms = 'Enter a valid bathroom count.';
  if (input.balconyCount !== '' && input.balconyCount !== null && input.balconyCount !== undefined
    && (!Number.isInteger(balconyCount) || balconyCount < 0 || balconyCount > 20)) errors.balconyCount = 'Enter a valid balcony count.';
  if (!FLAT_FURNISHING_OPTIONS.includes(input.furnishingStatus)) errors.furnishingStatus = 'Choose a furnishing status.';
  if (!FLAT_POSSESSION_OPTIONS.includes(input.possessionStatus)) errors.possessionStatus = 'Choose a possession status.';
  if (normalizedText(input.description).length > 4000) errors.description = 'Description must be 4,000 characters or fewer.';
  if (!Array.isArray(input.amenities) || input.amenities.length > 8
    || input.amenities.some((amenity) => !FLAT_AMENITY_OPTIONS.includes(amenity))) errors.amenities = 'Choose up to 8 amenities from the available options.';
  if (images.length < 1 || images.length > FLAT_MAX_IMAGES) errors.images = `Add 1 to ${FLAT_MAX_IMAGES} valid property images.`;
  else if (images.some((image) => !image || typeof image.url !== 'string' || !image.url.startsWith('https://')
    || typeof image.storagePath !== 'string' || !image.storagePath.startsWith('flat-listings/')
    || image.uploadedById !== undefined && (typeof image.uploadedById !== 'string' || !image.uploadedById)
    || image.contentType !== undefined && !FLAT_ALLOWED_IMAGE_TYPES.includes(image.contentType)
    || image.size !== undefined && (!Number.isFinite(Number(image.size)) || Number(image.size) <= 0 || Number(image.size) > FLAT_MAX_IMAGE_BYTES))) {
    errors.images = 'Remove any image that is incomplete or unsupported.';
  }

  if (category === FLAT_LISTING_CATEGORIES.RESALE) {
    if (input.propertyAgeYears !== '' && input.propertyAgeYears !== null && input.propertyAgeYears !== undefined
      && !isFiniteBetween(propertyAgeYears, 0, 100)) errors.propertyAgeYears = 'Property age must be between 0 and 100 years.';
  }
  if (category === FLAT_LISTING_CATEGORIES.NEW_PROJECT) {
    if (normalizedText(input.projectName).length < 2 || normalizedText(input.projectName).length > 160) errors.projectName = 'Enter the residential project name.';
    if (normalizedText(input.developer).length < 2 || normalizedText(input.developer).length > 160) errors.developer = 'Enter the developer name.';
    if (input.expectedCompletionDate && !isCalendarDate(input.expectedCompletionDate)) errors.expectedCompletionDate = 'Choose a valid expected completion date.';
  }

  return errors;
}

export function normalizeFlatSearchFilters(filters = {}) {
  const minArea = filterNumber(filters.minCarpetArea);
  const maxArea = filterNumber(filters.maxCarpetArea);
  const multiplier = filters.areaUnit === FLAT_AREA_UNITS.SQ_M ? AREA_SQ_FT_PER_SQ_M : 1;
  const category = Object.values(FLAT_LISTING_CATEGORIES).includes(filters.listingCategory) ? filters.listingCategory : undefined;
  const bhk = FLAT_BHK_OPTIONS.includes(filters.bhkConfiguration) ? filters.bhkConfiguration : undefined;
  const furnishing = FLAT_FURNISHING_OPTIONS.includes(filters.furnishingStatus) ? filters.furnishingStatus : undefined;
  const possession = FLAT_POSSESSION_OPTIONS.includes(filters.possessionStatus) ? filters.possessionStatus : undefined;
  return {
    listingCategory: category,
    city: normalizedText(filters.city) || undefined,
    locality: normalizedText(filters.locality) || undefined,
    bhkConfiguration: bhk,
    furnishingStatus: furnishing,
    possessionStatus: possession,
    minPrice: filterNumber(filters.minPrice),
    maxPrice: filterNumber(filters.maxPrice),
    minCarpetAreaSqFt: Number.isFinite(minArea) ? minArea * multiplier : null,
    maxCarpetAreaSqFt: Number.isFinite(maxArea) ? maxArea * multiplier : null
  };
}

export function paginateFlatListingRows(rows = [], pageSize = FLAT_PAGE_SIZE, offset = 0) {
  const boundedPageSize = Number.isInteger(pageSize) && pageSize > 0 ? Math.min(pageSize, 100) : FLAT_PAGE_SIZE;
  const boundedOffset = Number.isInteger(offset) && offset >= 0 ? offset : 0;
  const page = Array.isArray(rows) ? rows.slice(0, boundedPageSize) : [];
  return {
    items: page,
    hasMore: Array.isArray(rows) && rows.length > boundedPageSize,
    nextOffset: boundedOffset + page.length
  };
}

export function findExistingFlatLead(leads = [], phone = '', userId = '') {
  const phoneKey = (value) => String(value || '').replace(/\D/g, '').slice(-10);
  const requestedPhone = phoneKey(phone);
  if (!requestedPhone || !userId || !Array.isArray(leads)) return null;
  return leads.find((lead) => phoneKey(lead.phone) === requestedPhone
    && (lead.createdBy === userId || lead.userId === userId)) || null;
}

export function buildFlatInterestRecords({ listing, userId, name, phone, mode, date, time, createdDate }) {
  const linkedListing = {
    project: listing.title,
    projectId: listing.id,
    projectOwnerId: listing.ownerId || '',
    listingId: listing.id,
    flatListingId: listing.id,
    listingType: 'flat',
    listingCategory: listing.listingCategory,
    propertyType: 'flat',
    transactionType: 'buy'
  };
  return {
    lead: {
      createdBy: userId,
      name: String(name || '').trim(),
      phone,
      budget: formatFlatPrice(listing.price),
      stage: mode === 'visit' ? 'Book Visit' : 'View Property Details',
      date: createdDate,
      flatListingTitle: listing.title,
      source: 'flat-listing',
      ...linkedListing
    },
    visit: {
      createdBy: userId,
      buyerName: String(name || '').trim(),
      buyerPhone: phone,
      date,
      time,
      status: 'Scheduled',
      source: 'flat-listing',
      ...linkedListing
    }
  };
}

export function normalizeFlatListing(input = {}) {
  const specifications = input.specifications || {};
  const location = input.location || {};
  const categoryDetails = input.categoryDetails || {};
  const carpetAreaUnit = input.carpetAreaUnit || specifications.carpetAreaUnit || FLAT_AREA_UNITS.SQ_FT;
  const storedCarpetAreaSqFt = numberOrNull(input.carpetAreaSqFt ?? specifications.carpetAreaSqFt);
  const rawCarpetArea = numberOrNull(input.carpetArea);
  const carpetArea = rawCarpetArea ?? (storedCarpetAreaSqFt === null ? NaN
    : carpetAreaUnit === FLAT_AREA_UNITS.SQ_M ? storedCarpetAreaSqFt / AREA_SQ_FT_PER_SQ_M : storedCarpetAreaSqFt);
  const carpetAreaSqFt = storedCarpetAreaSqFt ?? (carpetAreaUnit === FLAT_AREA_UNITS.SQ_M
    ? carpetArea * AREA_SQ_FT_PER_SQ_M : carpetArea);
  const builtUpAreaUnit = input.builtUpAreaUnit || specifications.builtUpAreaUnit || carpetAreaUnit;
  const storedBuiltUpAreaSqFt = numberOrNull(input.builtUpAreaSqFt ?? specifications.builtUpAreaSqFt);
  const rawBuiltUpArea = numberOrNull(input.builtUpArea);
  const builtUpArea = rawBuiltUpArea ?? (storedBuiltUpAreaSqFt === null ? null
    : builtUpAreaUnit === FLAT_AREA_UNITS.SQ_M ? storedBuiltUpAreaSqFt / AREA_SQ_FT_PER_SQ_M : storedBuiltUpAreaSqFt);
  const latitude = numberOrNull(input.latitude ?? location.latitude);
  const longitude = numberOrNull(input.longitude ?? location.longitude);
  const amenities = [...new Set((Array.isArray(input.amenities) ? input.amenities : [])
    .filter((item) => FLAT_AMENITY_OPTIONS.includes(item)))].slice(0, 8);

  return {
    ...(input.id ? { id: input.id } : {}),
    propertyType: 'flat',
    transactionType: 'buy',
    listingCategory: input.listingCategory,
    title: normalizedText(input.title),
    description: normalizedText(input.description),
    price: Number(input.price),
    currency: 'INR',
    bhkConfiguration: input.bhkConfiguration || specifications.bhkConfiguration,
    carpetArea,
    carpetAreaUnit,
    carpetAreaSqFt,
    ...(builtUpArea === null ? {} : {
      builtUpArea,
      builtUpAreaUnit,
      builtUpAreaSqFt: storedBuiltUpAreaSqFt ?? (builtUpAreaUnit === FLAT_AREA_UNITS.SQ_M
        ? builtUpArea * AREA_SQ_FT_PER_SQ_M : builtUpArea)
    }),
    ...(numberOrNull(input.floorNumber ?? specifications.floorNumber) === null ? {} : { floorNumber: Number(input.floorNumber ?? specifications.floorNumber) }),
    ...(numberOrNull(input.totalFloors ?? specifications.totalFloors) === null ? {} : { totalFloors: Number(input.totalFloors ?? specifications.totalFloors) }),
    furnishingStatus: input.furnishingStatus || specifications.furnishingStatus,
    bathrooms: numberOrNull(input.bathrooms ?? specifications.bathrooms) === null ? null : Number(input.bathrooms ?? specifications.bathrooms),
    balconyCount: numberOrNull(input.balconyCount ?? specifications.balconyCount) === null ? null : Number(input.balconyCount ?? specifications.balconyCount),
    parkingAvailable: (input.parkingAvailable ?? specifications.parkingAvailable) === true,
    possessionStatus: input.possessionStatus || specifications.possessionStatus,
    address: normalizedText(input.address ?? location.address),
    locality: normalizedText(input.locality ?? location.locality),
    localityKey: normalizedKey(input.localityKey ?? location.localityKey ?? input.locality ?? location.locality),
    city: normalizedText(input.city ?? location.city),
    cityKey: normalizedKey(input.cityKey ?? location.cityKey ?? input.city ?? location.city),
    state: normalizedText(input.state ?? location.state),
    ...(latitude === null ? {} : { latitude, longitude }),
    ...((input.propertyAgeYears ?? categoryDetails.propertyAgeYears) !== undefined
      && numberOrNull(input.propertyAgeYears ?? categoryDetails.propertyAgeYears) !== null
      ? { propertyAgeYears: Number(input.propertyAgeYears ?? categoryDetails.propertyAgeYears) } : {}),
    ...(input.listingCategory === FLAT_LISTING_CATEGORIES.NEW_PROJECT ? {
      projectName: normalizedText(input.projectName ?? categoryDetails.projectName),
      developer: normalizedText(input.developer ?? categoryDetails.developer),
      ...((input.expectedCompletionDate ?? categoryDetails.expectedCompletionDate)
        ? { expectedCompletionDate: input.expectedCompletionDate ?? categoryDetails.expectedCompletionDate } : {})
    } : {}),
    amenities,
    images: (Array.isArray(input.images) ? input.images : []).slice(0, FLAT_MAX_IMAGES).map((image) => ({
      url: image.url,
      storagePath: image.storagePath,
      ...(image.uploadedById ? { uploadedById: image.uploadedById } : {}),
      ...(image.fileName ? { fileName: normalizedText(image.fileName).slice(0, 180) } : {}),
      ...(image.contentType ? { contentType: image.contentType } : {}),
      ...(Number.isFinite(Number(image.size)) ? { size: Number(image.size) } : {})
    })),
    primaryImage: input.images?.[0]?.url || input.primaryImage || '',
    ...(input.ownerId ? { ownerId: input.ownerId } : {}),
    ...(input.createdBy ? { createdBy: input.createdBy } : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.createdAt ? { createdAt: input.createdAt } : {}),
    ...(input.updatedAt ? { updatedAt: input.updatedAt } : {}),
    ...(input.reviewNote ? { reviewNote: input.reviewNote } : {}),
    ...(input.reviewedBy ? { reviewedBy: input.reviewedBy } : {}),
    ...(input.reviewedAt ? { reviewedAt: input.reviewedAt } : {})
  };
}

export function serializeFlatListing(input = {}) {
  const listing = normalizeFlatListing(input);
  const specifications = {
    bhkConfiguration: listing.bhkConfiguration,
    carpetAreaSqFt: listing.carpetAreaSqFt,
    carpetAreaUnit: listing.carpetAreaUnit,
    furnishingStatus: listing.furnishingStatus,
    bathrooms: listing.bathrooms,
    balconyCount: listing.balconyCount,
    parkingAvailable: listing.parkingAvailable,
    possessionStatus: listing.possessionStatus,
    ...(listing.builtUpAreaSqFt === undefined ? {} : {
      builtUpAreaSqFt: listing.builtUpAreaSqFt,
      builtUpAreaUnit: listing.builtUpAreaUnit
    }),
    ...(listing.floorNumber === undefined ? {} : { floorNumber: listing.floorNumber }),
    ...(listing.totalFloors === undefined ? {} : { totalFloors: listing.totalFloors })
  };
  const location = {
    address: listing.address,
    locality: listing.locality,
    localityKey: listing.localityKey,
    city: listing.city,
    cityKey: listing.cityKey,
    state: listing.state,
    ...(listing.latitude === undefined ? {} : { latitude: listing.latitude, longitude: listing.longitude })
  };
  const categoryDetails = listing.listingCategory === FLAT_LISTING_CATEGORIES.RESALE
    ? (listing.propertyAgeYears === undefined ? {} : { propertyAgeYears: listing.propertyAgeYears })
    : {
      projectName: listing.projectName,
      developer: listing.developer,
      ...(listing.expectedCompletionDate ? { expectedCompletionDate: listing.expectedCompletionDate } : {})
    };
  return {
    propertyType: 'flat',
    transactionType: 'buy',
    listingCategory: listing.listingCategory,
    title: listing.title,
    description: listing.description,
    price: listing.price,
    specifications,
    location,
    categoryDetails,
    amenities: listing.amenities,
    images: listing.images.map(({ url, storagePath }) => ({ url, storagePath }))
  };
}

export function formatFlatPrice(value) {
  const price = Number(value);
  return Number.isFinite(price) && price > 0
    ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(price)
    : 'Price unavailable';
}

export function formatFlatArea(value, unit = FLAT_AREA_UNITS.SQ_FT) {
  const area = Number(value);
  if (!Number.isFinite(area) || area <= 0) return 'Area unavailable';
  const formatted = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(area);
  return `${formatted} ${unit === FLAT_AREA_UNITS.SQ_M ? 'sq m' : 'sq ft'}`;
}

export function getFlatListingRouteId(pathname = '') {
  const match = String(pathname).match(/^\/flats\/([^/]+)\/?$/i);
  if (!match) return '';
  try { return decodeURIComponent(match[1]); } catch { return ''; }
}

export function getFlatListingRoutePath(listing) {
  const id = String(listing?.id || '').trim();
  return id ? `/flats/${encodeURIComponent(id)}` : '/flats';
}
