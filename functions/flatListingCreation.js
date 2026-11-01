const FLAT_CATEGORIES = new Set(['resale', 'new_project']);
const FLAT_BHK = new Set(['studio', '1bhk', '2bhk', '3bhk', '4bhk', '5bhk', '6bhk_plus']);
const FLAT_UNITS = new Set(['sq_ft', 'sq_m']);
const FLAT_FURNISHING = new Set(['unfurnished', 'semi_furnished', 'furnished']);
const FLAT_POSSESSION = new Set(['ready_to_move', 'under_construction']);
const FLAT_AMENITIES = new Set([
  'Lift', 'Security', 'Gym', 'Swimming Pool', 'Power Backup', 'Parking',
  "Children's Play Area", 'CCTV', 'Fire Safety', 'Water Supply', 'Clubhouse',
  'Intercom', 'Garden', 'Jogging Track', 'Visitor Parking', 'Rainwater Harvesting'
]);
const FLAT_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const BLOCKED_SELLER_STATUSES = new Set(['pending', 'rejected', 'suspended', 'disabled', 'inactive', 'revoked', 'deleted']);

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasOnlyKeys = (value, keys) => isRecord(value) && Object.keys(value).every((key) => keys.includes(key));
const validText = (value, min, max) => typeof value === 'string' && value.trim().length >= min && value.length <= max;
const validNumber = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const isIntegerBetween = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function fail(HttpsError, message, code = 'invalid-argument') {
  throw new HttpsError(code, message);
}

function validateFlatListing(data, listingId, actorUid, HttpsError) {
  const fields = ['propertyType', 'transactionType', 'listingCategory', 'title', 'description', 'price', 'specifications', 'location', 'categoryDetails', 'amenities', 'images'];
  if (!hasOnlyKeys(data, fields)
    || data.propertyType !== 'flat'
    || data.transactionType !== 'buy'
    || !FLAT_CATEGORIES.has(data.listingCategory)
    || !validText(data.title, 5, 120)
    || typeof data.description !== 'string'
    || data.description.length > 4000
    || !validNumber(data.price, 0.01, 100000000000)) {
    fail(HttpsError, 'Review the flat title, category, description, and price.');
  }

  const specs = data.specifications;
  const specFields = ['bhkConfiguration', 'carpetAreaSqFt', 'carpetAreaUnit', 'builtUpAreaSqFt', 'builtUpAreaUnit', 'floorNumber', 'totalFloors', 'furnishingStatus', 'bathrooms', 'balconyCount', 'parkingAvailable', 'possessionStatus'];
  if (!hasOnlyKeys(specs, specFields)
    || !FLAT_BHK.has(specs.bhkConfiguration)
    || !validNumber(specs.carpetAreaSqFt, 0.01, 2152782)
    || !FLAT_UNITS.has(specs.carpetAreaUnit)
    || !FLAT_FURNISHING.has(specs.furnishingStatus)
    || !FLAT_POSSESSION.has(specs.possessionStatus)
    || typeof specs.parkingAvailable !== 'boolean'
    || !(specs.bathrooms === null || isIntegerBetween(specs.bathrooms, 0, 20))
    || !(specs.balconyCount === null || isIntegerBetween(specs.balconyCount, 0, 20))
    || ('floorNumber' in specs && !validNumber(specs.floorNumber, -5, 200))
    || ('totalFloors' in specs && !isIntegerBetween(specs.totalFloors, 1, 200))
    || ('floorNumber' in specs && 'totalFloors' in specs && specs.floorNumber > specs.totalFloors)) {
    fail(HttpsError, 'Review the flat size, floor, and specification details.');
  }
  const hasBuiltUpArea = 'builtUpAreaSqFt' in specs || 'builtUpAreaUnit' in specs;
  if (hasBuiltUpArea && (!validNumber(specs.builtUpAreaSqFt, 0.01, 3229170) || !FLAT_UNITS.has(specs.builtUpAreaUnit))) {
    fail(HttpsError, 'Review the built-up area details.');
  }

  const location = data.location;
  const locationFields = ['address', 'locality', 'localityKey', 'city', 'cityKey', 'state', 'latitude', 'longitude'];
  if (!hasOnlyKeys(location, locationFields)
    || !validText(location.address, 3, 300)
    || !validText(location.locality, 2, 120)
    || !validText(location.localityKey, 2, 120)
    || !validText(location.city, 2, 100)
    || !validText(location.cityKey, 2, 100)
    || !validText(location.state, 2, 100)) {
    fail(HttpsError, 'Review the flat address and location details.');
  }
  const hasLatitude = 'latitude' in location;
  const hasLongitude = 'longitude' in location;
  if (hasLatitude !== hasLongitude
    || hasLatitude && (!validNumber(location.latitude, -90, 90) || !validNumber(location.longitude, -180, 180))) {
    fail(HttpsError, 'Choose a valid map location.');
  }

  const details = data.categoryDetails;
  if (!isRecord(details)) fail(HttpsError, 'Review the listing category details.');
  if (data.listingCategory === 'resale') {
    if (!hasOnlyKeys(details, ['propertyAgeYears'])
      || 'propertyAgeYears' in details && !validNumber(details.propertyAgeYears, 0, 100)) {
      fail(HttpsError, 'Review the resale property age.');
    }
  } else if (!hasOnlyKeys(details, ['projectName', 'developer', 'expectedCompletionDate'])
    || !validText(details.projectName, 2, 160)
    || !validText(details.developer, 2, 160)
    || 'expectedCompletionDate' in details && (typeof details.expectedCompletionDate !== 'string'
      || !/^\d{4}-\d{2}-\d{2}$/.test(details.expectedCompletionDate))) {
    fail(HttpsError, 'Review the new project details.');
  }

  if (!Array.isArray(data.amenities) || data.amenities.length > 8
    || new Set(data.amenities).size !== data.amenities.length
    || data.amenities.some((amenity) => !FLAT_AMENITIES.has(amenity))) {
    fail(HttpsError, 'Choose up to 8 valid amenities.');
  }

  if (!Array.isArray(data.images) || data.images.length < 1 || data.images.length > 12) {
    fail(HttpsError, 'Add 1 to 12 property images.');
  }
  for (const image of data.images) {
    if (!hasOnlyKeys(image, ['url', 'storagePath'])
      || typeof image.url !== 'string' || image.url.length > 2000
      || typeof image.storagePath !== 'string' || image.storagePath.length > 500
      || !image.storagePath.startsWith(`flat-listings/${actorUid}/${listingId}/`)) {
      fail(HttpsError, 'Remove any incomplete property images and upload them again.');
    }
    let parsedUrl;
    let objectPath;
    try {
      parsedUrl = new URL(image.url);
      const encodedObjectPath = parsedUrl.pathname.match(/^\/v0\/b\/[^/]+\/o\/(.+)$/)?.[1];
      objectPath = encodedObjectPath ? decodeURIComponent(encodedObjectPath) : '';
    } catch (_) {
      fail(HttpsError, 'Remove any incomplete property images and upload them again.');
    }
    if (parsedUrl.protocol !== 'https:'
      || parsedUrl.hostname !== 'firebasestorage.googleapis.com'
      || objectPath !== image.storagePath) {
      fail(HttpsError, 'Remove any incomplete property images and upload them again.');
    }
  }
}

function isFlatAdmin(profile = {}) {
  const role = String(profile.role || profile.permissions?.role || '').trim().toLowerCase();
  return (role === 'admin' || profile.admin === true || profile.permissions?.admin === true)
    && !profile.deleted && !profile.disabled;
}

function isApprovedFlatSeller(profile = {}) {
  const role = String(profile.role || profile.permissions?.role || '').trim().toLowerCase();
  const seller = role === 'seller' || profile.seller === true || profile.permissions?.seller === true;
  const statuses = [profile.status, profile.sellerStatus, profile.approvalStatus, profile.reviewStatus]
    .map((value) => String(value || '').trim().toLowerCase());
  return seller && !profile.deleted && !profile.disabled
    && !statuses.some((status) => BLOCKED_SELLER_STATUSES.has(status));
}

function createFlatListingHandler({ db, storage, FieldValue, HttpsError }) {
  return async (request) => {
    if (!request.auth) fail(HttpsError, 'You must be signed in.', 'unauthenticated');
    const actorUid = request.auth.uid;
    const listingId = typeof request.data?.listingId === 'string' ? request.data.listingId : '';
    const ownerId = typeof request.data?.ownerId === 'string' ? request.data.ownerId : '';
    const listingData = request.data?.listingData;
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(listingId) || !/^[A-Za-z0-9_-]{1,128}$/.test(ownerId)) {
      fail(HttpsError, 'A valid flat listing and owner are required.');
    }

    validateFlatListing(listingData, listingId, actorUid, HttpsError);

    const bucket = storage.bucket();
    await Promise.all(listingData.images.map(async (image) => {
      let metadata;
      try {
        [metadata] = await bucket.file(image.storagePath).getMetadata();
      } catch (_) {
        fail(HttpsError, 'A property image is no longer available. Upload it again.', 'failed-precondition');
      }
      const custom = metadata.metadata || {};
      const size = Number(metadata.size);
      if (!FLAT_IMAGE_TYPES.has(metadata.contentType)
        || !Number.isFinite(size) || size <= 0 || size > MAX_IMAGE_BYTES
        || custom.ownerId !== actorUid
        || custom.uploadedBy !== actorUid
        || custom.listingOwnerId !== ownerId
        || custom.listingId !== listingId
        || custom.mediaRole !== 'flat-image') {
        fail(HttpsError, 'A property image does not belong to this listing. Upload it again.', 'failed-precondition');
      }
    }));

    const actorRef = db.collection('users').doc(actorUid);
    const ownerRef = db.collection('users').doc(ownerId);
    const listingRef = db.collection('flatListings').doc(listingId);
    const notificationRef = db.collection('notifications').doc();
    await db.runTransaction(async (transaction) => {
      const [actorSnapshot, ownerSnapshot, listingSnapshot] = await Promise.all([
        transaction.get(actorRef),
        ownerId === actorUid ? Promise.resolve(null) : transaction.get(ownerRef),
        transaction.get(listingRef)
      ]);
      if (listingSnapshot.exists) fail(HttpsError, 'This listing has already been created. Refresh your flats list.', 'already-exists');
      if (!actorSnapshot.exists) fail(HttpsError, 'An approved Seller or Admin account is required.', 'permission-denied');
      const actorProfile = actorSnapshot.data();
      const admin = isFlatAdmin(actorProfile);
      const seller = isApprovedFlatSeller(actorProfile);
      if (!admin && !seller) fail(HttpsError, 'An approved Seller or Admin account is required.', 'permission-denied');
      if (!admin && ownerId !== actorUid) fail(HttpsError, 'Sellers can only create listings for their own account.', 'permission-denied');
      if (ownerId !== actorUid && (!admin || !ownerSnapshot?.exists || !isApprovedFlatSeller(ownerSnapshot.data()))) {
        fail(HttpsError, 'Choose an approved Seller for this listing.', 'failed-precondition');
      }

      const timestamp = FieldValue.serverTimestamp();
      transaction.create(listingRef, {
        ...listingData,
        ownerId,
        createdBy: actorUid,
        status: 'pending',
        createdAt: timestamp,
        updatedAt: timestamp
      });
      transaction.create(notificationRef, {
        recipientId: 'admins',
        title: 'New flat listing submitted',
        message: `${listingData.title} is waiting for review.`,
        listingId,
        type: 'flat_listing_submitted',
        read: false,
        channels: { inApp: true, whatsapp: false, sms: false, push: false },
        createdAt: timestamp
      });
    });

    return { listingId, status: 'pending' };
  };
}

module.exports = { createFlatListingHandler };
