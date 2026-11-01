import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FLAT_AREA_UNITS,
  FLAT_AMENITY_OPTIONS,
  FLAT_LISTING_CATEGORIES,
  formatFlatArea,
  formatFlatPrice,
  buildFlatInterestRecords,
  findExistingFlatLead,
  getFlatListingRouteId,
  getFlatListingRoutePath,
  isValidFlatCoordinates,
  normalizeFlatSearchFilters,
  normalizeFlatListing,
  paginateFlatListingRows,
  serializeFlatListing,
  validateFlatListing
} from './flatListings.js';

const validListing = (overrides = {}) => ({
  listingCategory: FLAT_LISTING_CATEGORIES.RESALE,
  title: 'Bright 2 BHK near Hinjawadi',
  price: 8500000,
  bhkConfiguration: '2bhk',
  carpetArea: 780,
  carpetAreaUnit: FLAT_AREA_UNITS.SQ_FT,
  furnishingStatus: 'semi_furnished',
  possessionStatus: 'ready_to_move',
  address: 'Wakad Road, Pune',
  locality: 'Wakad',
  city: 'Pune',
  state: 'Maharashtra',
  latitude: 18.60,
  longitude: 73.76,
  parkingAvailable: true,
  amenities: ['Lift', 'Security'],
  images: [{ url: 'https://firebasestorage.googleapis.com/image', storagePath: 'flat-listings/seller-1/listing-1/image.jpg', uploadedById: 'seller-1', fileName: 'image.jpg', contentType: 'image/jpeg', size: 1024 }],
  ...overrides
});

test('validates purchase-only resale flat data and required image', () => {
  assert.deepEqual(validateFlatListing(validListing()), {});
  assert.equal(validateFlatListing(validListing({ images: [] })).images, 'Add 1 to 12 valid property images.');
  assert.ok(validateFlatListing(validListing({ amenities: Array(9).fill('Lift') })).amenities);
  assert.ok(validateFlatListing(validListing({ amenities: [{ unsafe: true }] })).amenities);
  assert.ok(validateFlatListing(validListing({ amenities: ['Made up amenity'] })).amenities);
  assert.equal(FLAT_AMENITY_OPTIONS.includes('Security'), true);
});

test('requires project details only for new-project flats', () => {
  const input = validListing({ listingCategory: FLAT_LISTING_CATEGORIES.NEW_PROJECT, projectName: '', developer: '' });
  const errors = validateFlatListing(input);
  assert.equal(errors.projectName, 'Enter the residential project name.');
  assert.equal(errors.developer, 'Enter the developer name.');
  assert.equal(validateFlatListing({ ...input, projectName: 'Green Heights', developer: 'Acme Homes' }).projectName, undefined);
});

test('rejects invalid price, area, floor, and coordinates', () => {
  const errors = validateFlatListing(validListing({ price: 0, carpetArea: -5, floorNumber: 14, totalFloors: 8, latitude: 91 }));
  assert.ok(errors.price);
  assert.ok(errors.carpetArea);
  assert.ok(errors.floorNumber);
  assert.ok(errors.coordinates);
  assert.equal(isValidFlatCoordinates(18.5, 73.8), true);
  assert.equal(isValidFlatCoordinates(-91, 0), false);
  assert.equal(isValidFlatCoordinates(18.5, ''), false);
});

test('normalizes area units and searchable location keys without rental fields', () => {
  const normalized = normalizeFlatListing(validListing({
    listingCategory: FLAT_LISTING_CATEGORIES.NEW_PROJECT,
    carpetArea: 72,
    carpetAreaUnit: FLAT_AREA_UNITS.SQ_M,
    projectName: 'Skyline',
    developer: 'Zinoo Homes',
    locality: '  Baner '
  }));
  assert.equal(normalized.carpetAreaSqFt, 72 * 10.7639104167);
  assert.equal(normalized.localityKey, 'baner');
  assert.equal(normalized.propertyType, 'flat');
  assert.equal(normalized.transactionType, 'buy');
  assert.equal('rent' in normalized, false);
  assert.equal('propertyAgeYears' in normalized, false);
  assert.equal('projectName' in normalizeFlatListing(validListing()), false);

  const stored = serializeFlatListing(normalized);
  const restored = normalizeFlatListing(stored);
  assert.equal(stored.location.cityKey, 'pune');
  assert.equal(stored.specifications.bhkConfiguration, '2bhk');
  assert.equal('cityKey' in stored, false);
  assert.equal('projectName' in stored, false);
  assert.equal(restored.carpetArea, 72);
  assert.equal(restored.locality, 'Baner');
  assert.deepEqual(restored.amenities, normalized.amenities);
});

test('formats Indian currency and area and builds flat detail routes', () => {
  assert.match(formatFlatPrice(12500000), /₹/);
  assert.equal(formatFlatArea(720, 'sq_m'), '720 sq m');
  assert.equal(getFlatListingRoutePath({ id: 'flat 1' }), '/flats/flat%201');
  assert.equal(getFlatListingRouteId('/flats/flat%201'), 'flat 1');
  assert.equal(getFlatListingRouteId('/projects/project-1'), '');
});

test('normalizes buyer filters, including metric area and purchase range fields', () => {
  const filters = normalizeFlatSearchFilters({
    listingCategory: 'new_project', city: ' Pune ', locality: ' Baner ', bhkConfiguration: '2bhk',
    furnishingStatus: 'furnished', possessionStatus: 'under_construction', minPrice: '5000000',
    maxPrice: '12000000', minCarpetArea: '70', maxCarpetArea: '100', areaUnit: FLAT_AREA_UNITS.SQ_M
  });
  assert.equal(filters.listingCategory, 'new_project');
  assert.equal(filters.city, 'Pune');
  assert.equal(filters.locality, 'Baner');
  assert.equal(filters.bhkConfiguration, '2bhk');
  assert.equal(filters.minPrice, 5000000);
  assert.equal(filters.maxPrice, 12000000);
  assert.equal(filters.minCarpetAreaSqFt, 70 * 10.7639104167);
  assert.equal(filters.maxCarpetAreaSqFt, 100 * 10.7639104167);
  assert.equal('transactionType' in filters, false);
});

test('paginates a bounded result page and reports whether another page exists', () => {
  assert.deepEqual(paginateFlatListingRows(['a', 'b', 'c'], 2, 4), {
    items: ['a', 'b'], hasMore: true, nextOffset: 6
  });
  assert.deepEqual(paginateFlatListingRows(['a'], 2, 0), {
    items: ['a'], hasMore: false, nextOffset: 1
  });
});

test('flat enquiry reuses the buyer CRM lead and links lead and visit to the exact flat', () => {
  const priorLead = { id: 'existing-lead', phone: '+91 98765 43210', createdBy: 'buyer-1', projectId: 'plot-1' };
  assert.equal(findExistingFlatLead([priorLead], '9876543210', 'buyer-1'), priorLead);
  assert.equal(findExistingFlatLead([priorLead], '9876543210', 'buyer-2'), null);

  const records = buildFlatInterestRecords({
    listing: { id: 'flat-1', title: 'Bright Home', price: 8500000, ownerId: 'seller-1', listingCategory: 'resale' },
    userId: 'buyer-1', name: 'Asha Buyer', phone: '9876543210', mode: 'visit',
    date: '2026-10-22', time: '11:00 AM', createdDate: '2026-10-20'
  });
  for (const record of [records.lead, records.visit]) {
    assert.equal(record.projectId, 'flat-1');
    assert.equal(record.projectOwnerId, 'seller-1');
    assert.equal(record.flatListingId, 'flat-1');
    assert.equal(record.listingType, 'flat');
    assert.equal(record.transactionType, 'buy');
    assert.equal(record.source, 'flat-listing');
  }
  assert.equal(records.lead.stage, 'Book Visit');
  assert.equal(records.visit.date, '2026-10-22');
});
