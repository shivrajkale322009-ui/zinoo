import { collection, doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { execute } from 'firebase/firestore/pipelines';
import { db } from '../firebaseConfig';

const isValidCoordinatePair = (latitude, longitude) => (
  Number.isFinite(latitude)
  && Number.isFinite(longitude)
  && latitude >= -90
  && latitude <= 90
  && longitude >= -180
  && longitude <= 180
);

export const isOfficeActive = (office) => office?.isActive !== false;

export async function loadOfficeLocations() {
  const snapshot = await execute(db.pipeline().collection('offices'));
  return snapshot.results.map((result) => ({ id: result.id, ...result.data() }));
}

const publicOfficeRecord = ({ latitude, longitude, address = '' }) => ({
  latitude,
  longitude,
  ...(String(address).trim() ? { address: String(address).trim().slice(0, 500) } : {})
});

export async function syncPublicOfficeLocations(offices) {
  const validOffices = offices.filter((office) => (
    typeof office?.id === 'string'
    && isValidCoordinatePair(office.latitude, office.longitude)
  ));
  if (!validOffices.length) return;

  const currentSnapshot = await execute(db.pipeline().collection('publicOfficeLocations'));
  const currentById = new Map(currentSnapshot.results.map((item) => [item.id, item.data()]));
  const pending = validOffices.filter((office) => {
    if (!isOfficeActive(office)) return false;
    const current = currentById.get(office.id);
    const expected = publicOfficeRecord(office);
    return !current
      || current.latitude !== expected.latitude
      || current.longitude !== expected.longitude
      || (current.address || '') !== (expected.address || '');
  });

  // Each projection write is checked against its immutable source office by
  // getAfter(), so keep batches small enough for the rules access-call budget.
  for (let start = 0; start < pending.length; start += 10) {
    const batch = writeBatch(db);
    pending.slice(start, start + 10).forEach((office) => {
      batch.set(doc(db, 'publicOfficeLocations', office.id), publicOfficeRecord(office));
    });
    await batch.commit();
  }

  const pendingRemovals = validOffices.filter((office) => !isOfficeActive(office) && currentById.has(office.id));
  for (let start = 0; start < pendingRemovals.length; start += 10) {
    const batch = writeBatch(db);
    pendingRemovals.slice(start, start + 10).forEach((office) => {
      batch.delete(doc(db, 'publicOfficeLocations', office.id));
    });
    await batch.commit();
  }
}

export async function createOfficeLocation({ latitude, longitude, address = '' }, userId) {
  if (!isValidCoordinatePair(latitude, longitude)) {
    throw new Error('Choose a valid map location before saving.');
  }
  if (!userId) throw new Error('Your admin session has expired. Sign in again to save this location.');

  const record = {
    latitude,
    longitude,
    ...(String(address).trim() ? { address: String(address).trim().slice(0, 500) } : {}),
    createdBy: userId,
    createdAt: serverTimestamp(),
    isActive: true
  };
  const officeRef = doc(collection(db, 'offices'));
  const publicOfficeRef = doc(db, 'publicOfficeLocations', officeRef.id);
  const batch = writeBatch(db);
  batch.set(officeRef, record);
  batch.set(publicOfficeRef, publicOfficeRecord(record));
  await batch.commit();
  return { id: officeRef.id, ...record, createdAt: null, isActive: true };
}

export async function updateOfficeLocation(office, location, userId) {
  if (!office?.id || !isValidCoordinatePair(location?.latitude, location?.longitude)) {
    throw new Error('Choose a valid map location before saving.');
  }
  if (!userId) throw new Error('Your admin session has expired. Sign in again to edit this location.');

  const nextLocation = {
    latitude: location.latitude,
    longitude: location.longitude,
    ...(String(location.address || '').trim() ? { address: String(location.address).trim().slice(0, 500) } : {})
  };
  const officeRef = doc(db, 'offices', office.id);
  const publicOfficeRef = doc(db, 'publicOfficeLocations', office.id);
  const batch = writeBatch(db);
  batch.update(officeRef, {
    ...nextLocation,
    isActive: isOfficeActive(office),
    updatedAt: serverTimestamp(),
    updatedBy: userId
  });
  if (isOfficeActive(office)) batch.set(publicOfficeRef, publicOfficeRecord(nextLocation));
  else if ((await getDoc(publicOfficeRef)).exists()) batch.delete(publicOfficeRef);
  await batch.commit();
  return { ...office, ...nextLocation, isActive: isOfficeActive(office), updatedBy: userId };
}

export async function setOfficeLocationActive(office, isActive, userId) {
  if (!office?.id) throw new Error('Choose a saved office location.');
  if (typeof isActive !== 'boolean') throw new Error('Choose whether this office is active.');
  if (!userId) throw new Error('Your admin session has expired. Sign in again to update this office.');

  const officeRef = doc(db, 'offices', office.id);
  const publicOfficeRef = doc(db, 'publicOfficeLocations', office.id);
  const batch = writeBatch(db);
  batch.update(officeRef, { isActive, updatedAt: serverTimestamp(), updatedBy: userId });
  if (isActive) {
    if (!isValidCoordinatePair(office.latitude, office.longitude)) throw new Error('This office has invalid coordinates and cannot be activated.');
    batch.set(publicOfficeRef, publicOfficeRecord(office));
  } else if ((await getDoc(publicOfficeRef)).exists()) {
    batch.delete(publicOfficeRef);
  }
  await batch.commit();
  return { ...office, isActive, updatedBy: userId };
}
