import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  where
} from 'firebase/firestore';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let environment;

const flatImage = (listingId, uploaderId = 'seller-user') => ({
  url: 'https://firebasestorage.googleapis.com/v0/b/zinoo/o/flat-listings%2Fimage.jpg?alt=media&token=test',
  storagePath: `flat-listings/${uploaderId}/${listingId}/image.jpg`,
});
const flatListing = (listingId, overrides = {}) => {
  const uploaderId = overrides.createdBy || 'seller-user';
  const image = flatImage(listingId, uploaderId);
  const listingCategory = overrides.listingCategory || 'resale';
  const {
    listingCategory: _listingCategory,
    bhkConfiguration,
    possessionStatus,
    propertyAgeYears,
    projectName,
    developer,
    expectedCompletionDate,
    ...topLevelOverrides
  } = overrides;
  return {
    propertyType: 'flat', transactionType: 'buy', listingCategory,
    title: 'Bright home near Hinjawadi', description: '', price: 8500000,
    specifications: {
      bhkConfiguration: bhkConfiguration || '2bhk', carpetAreaSqFt: 780, carpetAreaUnit: 'sq_ft',
      furnishingStatus: 'semi_furnished', bathrooms: 2, balconyCount: 1, parkingAvailable: true,
      possessionStatus: possessionStatus || 'ready_to_move'
    },
    location: {
      address: 'Wakad Road, Pune', locality: 'Wakad', localityKey: 'wakad',
      city: 'Pune', cityKey: 'pune', state: 'Maharashtra'
    },
    categoryDetails: listingCategory === 'new_project'
      ? { projectName: projectName || 'Green Heights', developer: developer || 'Acme Homes', ...(expectedCompletionDate ? { expectedCompletionDate } : {}) }
      : propertyAgeYears === undefined ? {} : { propertyAgeYears },
    amenities: ['Lift'], images: [image], ownerId: 'seller-user', createdBy: uploaderId,
    status: 'pending', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    ...topLevelOverrides
  };
};

const financeLeadRecord = (ownerId = 'private-user', overrides = {}) => ({
  ownerId, createdBy: ownerId, assignedAgentId: ownerId, assignedAgentName: 'Finance agent',
  fullName: 'Asha Shah', mobile: '+91 98765 43210', mobileNormalized: '9876543210',
  email: '', preferredContactMethod: 'Phone', preferredContactTime: '',
  consentStatus: 'not_obtained', consentObtainedAt: null, consentPurpose: '',
  consentNoticeVersion: '', latestConsentEventId: '', leadSource: 'Direct enquiry',
  propertyCategory: 'Flat', transactionType: 'New purchase', propertyCity: 'Pune',
  propertyLocality: '', propertyValue: 0, propertyListingId: '', propertyStatus: 'Searching',
  loanCategory: 'Home Loan', desiredLoanAmount: 4500000, downPayment: 0,
  employmentCategory: 'Salaried', incomeRange: '', preferredLender: '', additionalNotes: '',
  status: 'New', statusSource: 'Internal', statusApplicationId: '', nextFollowUpAt: null,
  createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...overrides
});

const financePartnerRecord = (ownerId = 'private-user') => ({
  ownerId, name: 'Approved DSA Partner', partnerType: 'DSA network', loanCategories: ['Home Loan'],
  contactName: '', contactEmail: '', contactPhone: '', onboardingStatus: 'Active',
  agreementReference: '', agreementValidTo: null, notes: '', createdBy: ownerId,
  createdAt: serverTimestamp(), updatedAt: serverTimestamp()
});

const financeApplicationRecord = (ownerId, leadId, partnerId, overrides = {}) => ({
  ownerId, leadId, partnerId, partnerName: 'Approved DSA Partner', lenderName: '',
  loanCategory: 'Home Loan', requestedAmount: 4500000, referralDate: Timestamp.now(),
  partnerReference: '', status: 'Referred', statusSource: 'Internal', statusReportedAt: null,
  lastVerifiedAt: null, disbursalAmount: 0, disbursalConfirmed: false,
  disbursalConfirmedAt: null, commissionTermsReference: '', notes: '', createdBy: ownerId,
  createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...overrides
});

before(async () => {
  environment = await initializeTestEnvironment({
    projectId: 'zinoo-rules-test',
    firestore: { rules: await readFile(resolve(root, 'firestore.rules'), 'utf8') }
  });
});

beforeEach(async () => {
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, 'publicProjects', 'visible'), { projectName: 'Visible', slug: 'visible', publicVisibility: true, status: 'active' }),
      setDoc(doc(db, 'publicProjects', 'hidden'), { projectName: 'Hidden', slug: 'hidden', publicVisibility: false, status: 'active' }),
      setDoc(doc(db, 'publicProjects', 'inactive'), { projectName: 'Inactive', slug: 'inactive', publicVisibility: true, status: 'inactive' }),
      setDoc(doc(db, 'publicLocations', 'kuruli'), { name: 'Kuruli', slug: 'kuruli' }),
      setDoc(doc(db, 'publicProjectSlugs', 'visible'), { projectId: 'visible' }),
      setDoc(doc(db, 'users', 'seller-user'), { role: 'seller', permissions: { seller: true, admin: false } }),
      setDoc(doc(db, 'users', 'seller-target'), { role: 'seller', permissions: { seller: true, admin: false } }),
      setDoc(doc(db, 'users', 'admin-user'), { role: 'admin', permissions: { seller: true, admin: true } }),
      setDoc(doc(db, 'users', 'private-user'), { role: 'buyer' }),
      setDoc(doc(db, 'amenityCatalog', 'garden'), { name: 'Garden', isActive: true }),
      setDoc(doc(db, 'amenityCatalog', 'pool'), { name: 'Swimming Pool', isActive: false }),
      setDoc(doc(db, 'projects', 'seller-project'), {
        ownerId: 'seller-user', sellerUid: 'seller-user', name: 'Seller Project', status: 'pending',
        createdBy: 'seller-user', createdByRole: 'seller', description: 'Saved project description',
        shortDescription: 'Saved project description',
        display: { schemaVersion: 1, basic: { shortDescription: 'Saved project description' }, overview: { body: 'Saved project description' } }
      }),
      setDoc(doc(db, 'projects', 'other-project'), {
        ownerId: 'another-user', sellerUid: 'another-user', name: 'Other Project', status: 'pending',
        createdBy: 'another-user', createdByRole: 'seller'
      }),
      setDoc(doc(db, 'projects', 'active-project'), {
        ownerId: 'another-user', sellerUid: 'another-user', name: 'Active Project', status: 'active',
        createdBy: 'another-user', createdByRole: 'seller'
      }),
      setDoc(doc(db, 'layouts', 'public-layout'), { projectId: 'active-project', name: 'Master Layout' }),
      setDoc(doc(db, 'layouts', 'private-layout'), { projectId: 'seller-project', name: 'Draft Layout' }),
      ...['leads', 'cashbacks', 'notifications', 'sellerRequests', 'propertyAuditLogs', 'cashbackAuditLogs']
        .map((name) => setDoc(doc(db, name, 'private-record'), { ownerId: 'private-user' }))
    ]);
    await Promise.all([
      setDoc(doc(db, 'flatListings', 'active-flat'), { propertyType: 'flat', transactionType: 'buy', status: 'active', title: 'Public flat' }),
      setDoc(doc(db, 'flatListings', 'rental-flat'), { propertyType: 'flat', transactionType: 'rent', status: 'active', title: 'Rental flat' }),
      setDoc(doc(db, 'flatListings', 'pending-flat'), { propertyType: 'flat', transactionType: 'buy', status: 'pending', ownerId: 'seller-user' })
    ]);
  });
});

after(async () => environment?.cleanup());

test('unauthenticated clients read only explicitly public projections and locations', async () => {
  const db = environment.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(db, 'publicProjects', 'visible')));
  await assertFails(getDoc(doc(db, 'publicProjects', 'hidden')));
  await assertFails(getDoc(doc(db, 'publicProjects', 'inactive')));
  const visibleQuery = await assertSucceeds(getDocs(query(
    collection(db, 'publicProjects'),
    where('slug', '==', 'visible'),
    where('publicVisibility', '==', true),
    where('status', '==', 'active')
  )));
  assert.equal(visibleQuery.size, 1);
  await assertFails(getDocs(query(collection(db, 'publicProjects'), where('slug', '==', 'visible'))));
  await assertSucceeds(getDoc(doc(db, 'publicLocations', 'kuruli')));
});

test('unauthenticated clients cannot read private collections or slug registry', async () => {
  const db = environment.unauthenticatedContext().firestore();
  for (const name of [
    'projects', 'users', 'leads', 'cashbacks', 'notifications', 'sellerRequests',
    'propertyAuditLogs', 'cashbackAuditLogs', 'publicProjectSlugs', 'amenityCatalog'
  ]) await assertFails(getDoc(doc(db, name, name === 'projects' ? 'seller-project' : name === 'users' ? 'private-user' : name === 'publicProjectSlugs' ? 'visible' : 'private-record')));
});

test('unauthenticated clients can view layouts only for active public projects', async () => {
  const db = environment.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(db, 'layouts', 'public-layout')));
  await assertFails(getDoc(doc(db, 'layouts', 'private-layout')));
});

test('amenity master catalog is hidden from buyers and writable only by admins', async () => {
  const buyerDb = environment.authenticatedContext('private-user').firestore();
  const sellerDb = environment.authenticatedContext('seller-user').firestore();
  const adminDb = environment.authenticatedContext('admin-user').firestore();

  await assertFails(getDoc(doc(buyerDb, 'amenityCatalog', 'garden')));
  await assertSucceeds(getDocs(query(collection(sellerDb, 'amenityCatalog'), where('isActive', '==', true))));
  await assertFails(getDoc(doc(sellerDb, 'amenityCatalog', 'pool')));
  await assertFails(setDoc(doc(sellerDb, 'amenityCatalog', 'seller-created'), {
    name: 'Seller Amenity', isActive: true, createdAt: Timestamp.now(), updatedAt: Timestamp.now()
  }));
  await assertSucceeds(setDoc(doc(adminDb, 'amenityCatalog', 'clubhouse'), {
    name: 'Clubhouse', isActive: true, createdAt: Timestamp.now(), updatedAt: Timestamp.now()
  }));
});

test('public projection collections reject client writes', async () => {
  const db = environment.unauthenticatedContext().firestore();
  for (const name of ['publicProjects', 'publicLocations', 'publicProjectSlugs']) {
    await assertFails(setDoc(doc(db, name, 'client-write'), { publicVisibility: true }));
  }
});

test('admins can create a public office marker only with a matching active source office', async () => {
  const adminDb = environment.authenticatedContext('admin-user').firestore();
  const sellerDb = environment.authenticatedContext('seller-user').firestore();
  const officeRef = doc(adminDb, 'offices', 'new-office');
  const publicRef = doc(adminDb, 'publicOfficeLocations', 'new-office');
  const create = writeBatch(adminDb);
  create.set(officeRef, {
    latitude: 18.76, longitude: 73.86, address: 'New office address',
    createdAt: serverTimestamp(), createdBy: 'admin-user', isActive: true
  });
  create.set(publicRef, { latitude: 18.76, longitude: 73.86, address: 'New office address' });
  await assertSucceeds(create.commit());
  await assertFails(setDoc(doc(sellerDb, 'offices', 'seller-office'), {
    latitude: 18.76, longitude: 73.86, address: 'Seller office',
    createdAt: serverTimestamp(), createdBy: 'seller-user', isActive: true
  }));
});

test('admins can edit and deactivate office locations while buyer-map projections follow status', async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'offices', 'chakan-office'), {
      latitude: 18.76, longitude: 73.86, address: 'Old office address',
      createdAt: Timestamp.now(), createdBy: 'admin-user', isActive: true
    });
    await setDoc(doc(db, 'publicOfficeLocations', 'chakan-office'), {
      latitude: 18.76, longitude: 73.86, address: 'Old office address'
    });
  });

  const adminDb = environment.authenticatedContext('admin-user').firestore();
  const buyerDb = environment.unauthenticatedContext().firestore();
  const sellerDb = environment.authenticatedContext('seller-user').firestore();
  const officeRef = doc(adminDb, 'offices', 'chakan-office');
  const publicRef = doc(adminDb, 'publicOfficeLocations', 'chakan-office');

  const edit = writeBatch(adminDb);
  edit.update(officeRef, {
    latitude: 18.77, longitude: 73.87, address: 'Updated office address', isActive: true,
    updatedAt: serverTimestamp(), updatedBy: 'admin-user'
  });
  edit.set(publicRef, { latitude: 18.77, longitude: 73.87, address: 'Updated office address' });
  await assertSucceeds(edit.commit());
  await assertSucceeds(getDoc(doc(buyerDb, 'publicOfficeLocations', 'chakan-office')));
  await assertFails(getDoc(doc(sellerDb, 'offices', 'chakan-office')));
  await assertFails(updateDoc(doc(sellerDb, 'offices', 'chakan-office'), {
    address: 'Seller changed this', isActive: true, updatedAt: serverTimestamp(), updatedBy: 'seller-user'
  }));
  const blockedPublicDelete = writeBatch(adminDb);
  blockedPublicDelete.delete(publicRef);
  await assertFails(blockedPublicDelete.commit());

  const deactivate = writeBatch(adminDb);
  deactivate.update(officeRef, { isActive: false, updatedAt: serverTimestamp(), updatedBy: 'admin-user' });
  deactivate.delete(publicRef);
  await assertSucceeds(deactivate.commit());
  const deactivatedProjection = await assertSucceeds(getDoc(doc(buyerDb, 'publicOfficeLocations', 'chakan-office')));
  assert.equal(deactivatedProjection.exists(), false);

  const reactivate = writeBatch(adminDb);
  reactivate.update(officeRef, { isActive: true, updatedAt: serverTimestamp(), updatedBy: 'admin-user' });
  reactivate.set(publicRef, { latitude: 18.77, longitude: 73.87, address: 'Updated office address' });
  await assertSucceeds(reactivate.commit());
  await assertSucceeds(getDoc(doc(buyerDb, 'publicOfficeLocations', 'chakan-office')));

  const mismatched = writeBatch(adminDb);
  mismatched.update(officeRef, { address: 'Source address', updatedAt: serverTimestamp(), updatedBy: 'admin-user' });
  mismatched.set(publicRef, { latitude: 18.77, longitude: 73.87, address: 'Different public address' });
  await assertFails(mismatched.commit());
});

test('existing seller and admin project permissions remain intact', async () => {
  const sellerDb = environment.authenticatedContext('seller-user').firestore();
  const adminDb = environment.authenticatedContext('admin-user').firestore();
  await assertSucceeds(getDoc(doc(sellerDb, 'projects', 'seller-project')));
  await assertFails(getDoc(doc(sellerDb, 'projects', 'other-project')));
  await assertSucceeds(setDoc(doc(sellerDb, 'projects', 'new-seller-project'), {
    ownerId: 'seller-user', sellerUid: 'seller-user', name: 'New Seller Project', status: 'pending',
    createdBy: 'seller-user', createdByRole: 'seller'
  }));
  await assertSucceeds(getDoc(doc(adminDb, 'projects', 'other-project')));
});

test('only admins can edit project About fields through direct Firestore writes', async () => {
  const sellerDb = environment.authenticatedContext('seller-user').firestore();
  const buyerDb = environment.authenticatedContext('private-user').firestore();
  const adminDb = environment.authenticatedContext('admin-user').firestore();
  const projectRef = (db) => doc(db, 'projects', 'seller-project');

  await assertSucceeds(updateDoc(projectRef(sellerDb), { name: 'Seller Project Updated' }));
  await assertFails(updateDoc(projectRef(sellerDb), { description: 'Seller changed this text' }));
  await assertFails(updateDoc(projectRef(sellerDb), { 'display.overview.body': 'Seller changed this text' }));
  await assertFails(updateDoc(projectRef(sellerDb), { shortDescription: 'Seller changed this text' }));
  await assertFails(updateDoc(projectRef(buyerDb), { description: 'Buyer changed this text' }));
  await assertFails(updateDoc(projectRef(adminDb), { description: 'x'.repeat(2001) }));
  await assertSucceeds(updateDoc(projectRef(adminDb), { description: 'Admin changed this text' }));
});

test('admins can update legacy projects that do not yet have sellerUid', async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'projects', 'legacy-project'), {
      ownerId: 'seller-user', sellerId: 'seller-user', name: 'Legacy Project',
      status: 'pending', createdBy: 'seller-user', createdByRole: 'seller'
    });
  });

  const adminDb = environment.authenticatedContext('admin-user').firestore();
  await assertSucceeds(setDoc(doc(adminDb, 'projects', 'legacy-project'), {
    ownerId: 'seller-user', sellerId: 'seller-user', name: 'Updated Legacy Project',
    status: 'pending', createdBy: 'seller-user', createdByRole: 'seller'
  }));
});

test('public flat discovery exposes only active flat purchases and excludes rentals', async () => {
  const db = environment.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(db, 'flatListings', 'active-flat')));
  await assertFails(getDoc(doc(db, 'flatListings', 'rental-flat')));
  await assertFails(getDoc(doc(db, 'flatListings', 'pending-flat')));
  const flats = await assertSucceeds(getDocs(query(
    collection(db, 'flatListings'),
    where('propertyType', '==', 'flat'),
    where('transactionType', '==', 'buy'),
    where('status', '==', 'active')
  )));
  assert.deepEqual(flats.docs.map((item) => item.id), ['active-flat']);
  await assertFails(getDocs(collection(db, 'flatListings')));
});

test('approved sellers can create resale and new-project purchase flats only', async () => {
  const sellerDb = environment.authenticatedContext('seller-user').firestore();
  await assertSucceeds(setDoc(doc(sellerDb, 'flatListings', 'resale-flat'), flatListing('resale-flat')));
  await assertSucceeds(updateDoc(doc(sellerDb, 'flatListings', 'resale-flat'), {
    description: 'A bright home with an updated description.', updatedAt: serverTimestamp()
  }));
  await assertFails(setDoc(doc(sellerDb, 'flatListings', 'resale-flat'), flatListing('resale-flat')));
  await assertFails(setDoc(doc(sellerDb, 'flatListings', 'invalid-amenity'), flatListing('invalid-amenity', {
    amenities: [{ unsafe: true }]
  })));
  await assertFails(updateDoc(doc(sellerDb, 'flatListings', 'resale-flat'), { ownerId: 'seller-target', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(sellerDb, 'flatListings', 'resale-flat'), { status: 'active', updatedAt: serverTimestamp() }));

  await assertSucceeds(setDoc(doc(sellerDb, 'flatListings', 'new-project-flat'), flatListing('new-project-flat', {
    listingCategory: 'new_project', possessionStatus: 'under_construction',
    projectName: 'Green Heights', developer: 'Acme Homes', expectedCompletionDate: '2027-06-30'
  })));
  await assertFails(setDoc(doc(sellerDb, 'flatListings', 'rental-attempt'), flatListing('rental-attempt', { transactionType: 'rent' })));
  await assertFails(setDoc(doc(sellerDb, 'flatListings', 'unrelated-type'), flatListing('unrelated-type', { propertyType: 'plot' })));

  const buyerDb = environment.authenticatedContext('private-user').firestore();
  await assertFails(setDoc(doc(buyerDb, 'flatListings', 'buyer-attempt'), flatListing('buyer-attempt', {
    ownerId: 'private-user', createdBy: 'private-user'
  })));
});

test('admins can create for approved sellers and publish while ownership stays fixed', async () => {
  const adminDb = environment.authenticatedContext('admin-user').firestore();
  await assertFails(setDoc(doc(adminDb, 'flatListings', 'unexpected-field'), flatListing('unexpected-field', {
    createdBy: 'admin-user', ownerId: 'seller-target', createdByRole: 'admin'
  })));
  await assertSucceeds(setDoc(doc(adminDb, 'flatListings', 'admin-created-flat'), flatListing('admin-created-flat', {
    createdBy: 'admin-user', ownerId: 'seller-target'
  })));
  await assertFails(updateDoc(doc(adminDb, 'flatListings', 'admin-created-flat'), {
    status: 'active', reviewNote: 'Internal review text must stay private.', updatedAt: serverTimestamp()
  }));
  await assertSucceeds(updateDoc(doc(adminDb, 'flatListings', 'admin-created-flat'), {
    status: 'active', reviewedBy: 'admin-user', reviewedAt: serverTimestamp(), updatedAt: serverTimestamp()
  }));
  const publicFlat = await assertSucceeds(getDoc(doc(
    environment.unauthenticatedContext().firestore(), 'flatListings', 'admin-created-flat'
  )));
  assert.equal('reviewNote' in publicFlat.data(), false);
  await assertFails(updateDoc(doc(adminDb, 'flatListings', 'admin-created-flat'), {
    price: -1, updatedAt: serverTimestamp()
  }));
  await assertFails(updateDoc(doc(adminDb, 'flatListings', 'admin-created-flat'), {
    ownerId: 'private-user', updatedAt: serverTimestamp()
  }));
});

test('finance lead reads and writes are scoped to the authenticated agent', async () => {
  const ownerDb = environment.authenticatedContext('private-user').firestore();
  const otherDb = environment.authenticatedContext('seller-user').firestore();
  const ownerLead = doc(ownerDb, 'financeLeads', 'owner-lead');
  await assertSucceeds(setDoc(ownerLead, financeLeadRecord()));
  await assertSucceeds(getDoc(ownerLead));
  await assertFails(getDoc(doc(otherDb, 'financeLeads', 'owner-lead')));
  await assertFails(setDoc(doc(otherDb, 'financeLeads', 'forged-owner'), financeLeadRecord('private-user')));
  await assertFails(updateDoc(ownerLead, { ownerId: 'seller-user', updatedAt: serverTimestamp() }));
  await assertFails(updateDoc(ownerLead, { status: 'Referred to Partner', updatedAt: serverTimestamp() }));
});

test('finance consent status changes require an immutable matching consent event', async () => {
  const db = environment.authenticatedContext('private-user').firestore();
  const leadRef = doc(db, 'financeLeads', 'consent-lead');
  await assertSucceeds(setDoc(leadRef, financeLeadRecord()));
  const consentId = 'consent-event-grant';
  const purpose = 'Share the customer’s finance enquiry with an authorised loan partner for referral follow-up.';
  const grant = writeBatch(db);
  grant.update(leadRef, {
    consentStatus: 'obtained', consentObtainedAt: Timestamp.now(), consentPurpose: purpose,
    consentNoticeVersion: 'finance-referral-v1', latestConsentEventId: consentId, updatedAt: serverTimestamp()
  });
  grant.set(doc(db, 'financeConsentRecords', consentId), {
    ownerId: 'private-user', actorId: 'private-user', leadId: 'consent-lead', action: 'granted',
    purpose, noticeVersion: 'finance-referral-v1', eventAt: serverTimestamp()
  });
  await assertSucceeds(grant.commit());
  await assertFails(updateDoc(leadRef, { consentStatus: 'revoked', updatedAt: serverTimestamp() }));

  const revokeId = 'consent-event-revoked';
  const revoke = writeBatch(db);
  revoke.update(leadRef, { consentStatus: 'revoked', latestConsentEventId: revokeId, updatedAt: serverTimestamp() });
  revoke.set(doc(db, 'financeConsentRecords', revokeId), {
    ownerId: 'private-user', actorId: 'private-user', leadId: 'consent-lead', action: 'revoked',
    purpose, noticeVersion: 'finance-referral-v1', eventAt: serverTimestamp()
  });
  await assertSucceeds(revoke.commit());
});

test('applications require a consented lead and an active agent-owned partner', async () => {
  const db = environment.authenticatedContext('private-user').firestore();
  const leadRef = doc(db, 'financeLeads', 'application-lead');
  const partnerRef = doc(db, 'financePartners', 'application-partner');
  await assertSucceeds(setDoc(leadRef, financeLeadRecord()));
  await assertSucceeds(setDoc(partnerRef, financePartnerRecord()));
  const applicationRef = doc(db, 'financeApplications', 'application-1');
  await assertFails(setDoc(applicationRef, financeApplicationRecord('private-user', 'application-lead', 'application-partner')));

  const consentId = 'application-consent-event';
  const purpose = 'Share the customer’s finance enquiry with an authorised loan partner for referral follow-up.';
  const consent = writeBatch(db);
  consent.update(leadRef, {
    consentStatus: 'obtained', consentObtainedAt: Timestamp.now(), consentPurpose: purpose,
    consentNoticeVersion: 'finance-referral-v1', latestConsentEventId: consentId, updatedAt: serverTimestamp()
  });
  consent.set(doc(db, 'financeConsentRecords', consentId), {
    ownerId: 'private-user', actorId: 'private-user', leadId: 'application-lead', action: 'granted',
    purpose, noticeVersion: 'finance-referral-v1', eventAt: serverTimestamp()
  });
  await assertSucceeds(consent.commit());
  await assertFails(setDoc(applicationRef, financeApplicationRecord('private-user', 'application-lead', 'application-partner', {
    status: 'Disbursed', statusSource: 'Partner confirmed', statusReportedAt: Timestamp.now(), lastVerifiedAt: Timestamp.now(),
    disbursalAmount: 4000000, disbursalConfirmed: true, disbursalConfirmedAt: Timestamp.now()
  })));

  const createReferral = writeBatch(db);
  createReferral.set(applicationRef, financeApplicationRecord('private-user', 'application-lead', 'application-partner'));
  createReferral.update(leadRef, { status: 'Referred to Partner', statusSource: 'Internal', statusApplicationId: 'application-1', updatedAt: serverTimestamp() });
  await assertSucceeds(createReferral.commit());
  await assertFails(updateDoc(applicationRef, {
    status: 'Disbursed', statusSource: 'Partner reported', statusReportedAt: Timestamp.now(),
    disbursalAmount: 4000000, disbursalConfirmed: true, disbursalConfirmedAt: Timestamp.now(),
    updatedAt: serverTimestamp()
  }));
  await assertFails(getDoc(doc(environment.authenticatedContext('seller-user').firestore(), 'financeApplications', 'application-1')));
});

test('call activities are readable only by the recording agent and cannot be client-written', async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'callActivities', 'private-call'), {
      agentId: 'agent-one', phoneNumberNormalized: '+919876543210', direction: 'incoming',
      startedAt: Timestamp.now(), callStatus: 'missed', createdAt: Timestamp.now()
    });
  });
  const agentDb = environment.authenticatedContext('agent-one').firestore();
  const otherDb = environment.authenticatedContext('agent-two').firestore();
  await assertSucceeds(getDoc(doc(agentDb, 'callActivities', 'private-call')));
  await assertFails(getDoc(doc(otherDb, 'callActivities', 'private-call')));
  await assertFails(getDoc(doc(environment.authenticatedContext('admin-user').firestore(), 'callActivities', 'private-call')));
  await assertFails(setDoc(doc(agentDb, 'callActivities', 'forged-call'), {
    agentId: 'agent-one', phoneNumberNormalized: '+919876543210', direction: 'outgoing', callStatus: 'connected'
  }));
  await assertFails(getDocs(collection(otherDb, 'callActivities')));
});
