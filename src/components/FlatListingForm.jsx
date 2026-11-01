import React, { useRef, useState } from 'react';
import { ArrowLeft, ImagePlus, LoaderCircle, MapPin, Plus, Trash2, Upload } from 'lucide-react';
import FlatLocationPicker from './FlatLocationPicker';
import { createFlatListingId, removeFlatListingImage, uploadFlatListingImage } from '../services/flatListingService';
import { CHAKAN_LOCATION } from '../utils/chakanLocation';
import {
  FLAT_ALLOWED_IMAGE_TYPES,
  FLAT_AMENITY_OPTIONS,
  FLAT_AREA_UNITS,
  FLAT_BHK_OPTIONS,
  FLAT_FURNISHING_OPTIONS,
  FLAT_LISTING_CATEGORIES,
  FLAT_MAX_IMAGES,
  FLAT_POSSESSION_OPTIONS,
  normalizeFlatListing,
  validateFlatListing
} from '../utils/flatListings';

const toFormValues = (listing) => listing ? ({
  ...listing,
  images: Array.isArray(listing.images) ? listing.images : [],
  amenities: Array.isArray(listing.amenities) ? listing.amenities : [],
  carpetAreaUnit: listing.carpetAreaUnit || FLAT_AREA_UNITS.SQ_FT,
  builtUpAreaUnit: listing.builtUpAreaUnit || listing.carpetAreaUnit || FLAT_AREA_UNITS.SQ_FT
}) : ({
  listingCategory: FLAT_LISTING_CATEGORIES.RESALE,
  title: '',
  description: '',
  price: '',
  bhkConfiguration: '2bhk',
  carpetArea: '',
  carpetAreaUnit: FLAT_AREA_UNITS.SQ_FT,
  builtUpArea: '',
  builtUpAreaUnit: FLAT_AREA_UNITS.SQ_FT,
  floorNumber: '',
  totalFloors: '',
  furnishingStatus: 'semi_furnished',
  bathrooms: '',
  balconyCount: '',
  parkingAvailable: false,
  possessionStatus: 'ready_to_move',
  propertyAgeYears: '',
  address: '',
  locality: 'Chakan',
  city: 'Pune',
  state: 'Maharashtra',
  latitude: CHAKAN_LOCATION.latitude,
  longitude: CHAKAN_LOCATION.longitude,
  projectName: '',
  developer: '',
  expectedCompletionDate: '',
  amenities: [],
  images: []
});

const options = (values) => values.map((value) => <option key={value} value={value}>{value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())}</option>);

export default function FlatListingForm({
  user,
  isAdmin = false,
  ownerId,
  listing = null,
  onSave,
  onCancel,
  onSuccess
}) {
  const [values, setValues] = useState(() => toFormValues(listing));
  const [errors, setErrors] = useState({});
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [saved, setSaved] = useState(false);
  const [savedId, setSavedId] = useState(listing?.id || '');
  const fileInputRef = useRef(null);
  const savingRef = useRef(false);
  const uploadSessionRef = useRef([]);
  const listingIdRef = useRef(listing?.id || createFlatListingId());

  const update = (field, value) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setSubmitError('');
    setSaved(false);
  };

  const updateLocation = (changes) => {
    setValues((current) => ({ ...current, ...changes }));
    setErrors((current) => ({ ...current, address: undefined, locality: undefined, city: undefined, state: undefined, coordinates: undefined }));
    setSubmitError('');
    setSaved(false);
  };

  const handleImageFiles = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    setUploadError('');
    if (!files.length) return;
    if (values.images.length + files.length > FLAT_MAX_IMAGES) {
      setUploadError(`Add no more than ${FLAT_MAX_IMAGES} images.`);
      return;
    }
    const invalid = files.find((file) => (!FLAT_ALLOWED_IMAGE_TYPES.includes(file.type) && file.type !== 'image/svg+xml' && !/\.svg$/i.test(file.name)) || file.size <= 0 || file.size > 10 * 1024 * 1024);
    if (invalid) {
      setUploadError('Images must be JPG, PNG, WebP, or SVG and 10 MB or smaller.');
      return;
    }
    if (!user?.uid) {
      setUploadError('Sign in again before uploading images.');
      return;
    }

    setUploading(true);
    const uploads = [];
    try {
      for (const file of files) {
        const image = await uploadFlatListingImage({
          file,
          listingId: listingIdRef.current,
          uploaderId: user.uid,
          ownerId,
          uploadedByRole: isAdmin ? 'admin' : 'seller',
          onProgress: setUploadProgress
        });
        uploads.push(image);
        uploadSessionRef.current.push(image.storagePath);
      }
      setValues((current) => ({ ...current, images: [...current.images, ...uploads] }));
      setErrors((current) => ({ ...current, images: undefined }));
      setSaved(false);
    } catch (error) {
      await Promise.allSettled(uploads.map((image) => removeFlatListingImage(image.storagePath)));
      const uploadedPaths = new Set(uploads.map((image) => image.storagePath));
      uploadSessionRef.current = uploadSessionRef.current.filter((path) => !uploadedPaths.has(path));
      console.error('[Zinoo Flats] Image upload failed:', error?.code || error?.message);
      setUploadError(error?.message || 'Unable to upload the selected image. Please try again.');
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const removeImage = async (index) => {
    const image = values.images[index];
    setValues((current) => ({ ...current, images: current.images.filter((_, imageIndex) => imageIndex !== index) }));
    setErrors((current) => ({ ...current, images: undefined }));
    setSaved(false);
    if (image?.storagePath && uploadSessionRef.current.includes(image.storagePath)) {
      await removeFlatListingImage(image.storagePath).catch(() => undefined);
      uploadSessionRef.current = uploadSessionRef.current.filter((path) => path !== image.storagePath);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (savingRef.current || uploading) return;
    setSubmitError('');
    const nextValues = {
      ...values,
      amenities: [...new Set(values.amenities || [])]
    };
    const validationErrors = validateFlatListing(nextValues);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length) return;
    if (!ownerId || !user?.uid) {
      setSubmitError('Your account session is not ready. Refresh the page and try again.');
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const normalized = normalizeFlatListing(nextValues);
      await onSave?.({
        values: normalized,
        rawValues: nextValues,
        listingId: listingIdRef.current,
        ownerId,
        existingListing: listing
      });
      setSaved(true);
      setSavedId(listing?.id || listingIdRef.current);
      uploadSessionRef.current = [];
      onSuccess?.(listing ? 'Flat listing updated and sent for review.' : 'Flat listing submitted for review.');
    } catch (error) {
      if (error?.validationErrors) setErrors(error.validationErrors);
      setSubmitError(error?.message || 'Unable to save this flat listing. Please try again.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const category = values.listingCategory;

  return <form className="flat-listing-form" onSubmit={submit} noValidate>
    <header className="flat-listing-form-header">
      <button type="button" className="flat-listing-back" onClick={onCancel} aria-label="Back to flats"><ArrowLeft size={19} /></button>
      <div><span>{listing ? 'Update listing' : 'Seller listing'}</span><h2>{listing ? 'Edit flat details' : 'Add a flat for sale'}</h2><p>Share accurate details so buyers can compare the home clearly.</p></div>
    </header>

    <div className="flat-listing-form-body">
      <section className="flat-form-section">
        <div className="flat-form-section-heading"><span>01</span><div><h3>Listing type</h3><p>Choose the type of flat you are selling.</p></div></div>
        <div className="flat-category-choice" role="group" aria-label="Flat listing category">
          <button type="button" className={category === FLAT_LISTING_CATEGORIES.RESALE ? 'selected' : ''} onClick={() => update('listingCategory', FLAT_LISTING_CATEGORIES.RESALE)}>
            <strong>Resale flat</strong><span>Previously owned and available to buy</span>
          </button>
          <button type="button" className={category === FLAT_LISTING_CATEGORIES.NEW_PROJECT ? 'selected' : ''} onClick={() => update('listingCategory', FLAT_LISTING_CATEGORIES.NEW_PROJECT)}>
            <strong>New project flat</strong><span>New homes in a residential development</span>
          </button>
        </div>
        {errors.listingCategory && <small className="flat-field-error">{errors.listingCategory}</small>}
      </section>

      <section className="flat-form-section">
        <div className="flat-form-section-heading"><span>02</span><div><h3>Flat details</h3><p>Tell buyers the essentials first.</p></div></div>
        <div className="flat-form-grid">
          <label className="flat-field flat-field-wide"><span>Listing title <b>*</b></span><input value={values.title} maxLength={120} onChange={(event) => update('title', event.target.value)} placeholder="Example: Bright 2 BHK near Baner High Street" aria-invalid={Boolean(errors.title)} />{errors.title && <small>{errors.title}</small>}</label>
          <label className="flat-field"><span>Purchase price (₹) <b>*</b></span><input type="number" inputMode="numeric" min="1" max="100000000000" step="1000" value={values.price} onChange={(event) => update('price', event.target.value)} placeholder="8500000" aria-invalid={Boolean(errors.price)} />{errors.price && <small>{errors.price}</small>}</label>
          <label className="flat-field"><span>BHK configuration <b>*</b></span><select value={values.bhkConfiguration} onChange={(event) => update('bhkConfiguration', event.target.value)} aria-invalid={Boolean(errors.bhkConfiguration)}>{options(FLAT_BHK_OPTIONS)}</select>{errors.bhkConfiguration && <small>{errors.bhkConfiguration}</small>}</label>
          <label className="flat-field"><span>Carpet area <b>*</b></span><input type="number" min="1" step="1" value={values.carpetArea} onChange={(event) => update('carpetArea', event.target.value)} placeholder="780" aria-invalid={Boolean(errors.carpetArea)} /></label>
          <label className="flat-field"><span>Carpet area unit <b>*</b></span><select value={values.carpetAreaUnit} onChange={(event) => update('carpetAreaUnit', event.target.value)}><option value="sq_ft">Square feet</option><option value="sq_m">Square metres</option></select></label>
          {errors.carpetArea && <small className="flat-field-error flat-field-wide-error">{errors.carpetArea}</small>}
          <label className="flat-field"><span>Built-up area (optional)</span><input type="number" min="1" step="1" value={values.builtUpArea ?? ''} onChange={(event) => update('builtUpArea', event.target.value)} placeholder="900" aria-invalid={Boolean(errors.builtUpArea)} />{errors.builtUpArea && <small>{errors.builtUpArea}</small>}</label>
          <label className="flat-field"><span>Built-up area unit</span><select value={values.builtUpAreaUnit || values.carpetAreaUnit} onChange={(event) => update('builtUpAreaUnit', event.target.value)}><option value="sq_ft">Square feet</option><option value="sq_m">Square metres</option></select></label>
          <label className="flat-field"><span>Floor number (optional)</span><input type="number" min="-5" max="200" step="1" value={values.floorNumber ?? ''} onChange={(event) => update('floorNumber', event.target.value)} placeholder="6" aria-invalid={Boolean(errors.floorNumber)} />{errors.floorNumber && <small>{errors.floorNumber}</small>}</label>
          <label className="flat-field"><span>Total floors (optional)</span><input type="number" min="1" max="200" step="1" value={values.totalFloors ?? ''} onChange={(event) => update('totalFloors', event.target.value)} placeholder="14" aria-invalid={Boolean(errors.totalFloors)} />{errors.totalFloors && <small>{errors.totalFloors}</small>}</label>
          <label className="flat-field"><span>Furnishing status <b>*</b></span><select value={values.furnishingStatus} onChange={(event) => update('furnishingStatus', event.target.value)}>{options(FLAT_FURNISHING_OPTIONS)}</select></label>
          <label className="flat-field"><span>Possession status <b>*</b></span><select value={values.possessionStatus} onChange={(event) => update('possessionStatus', event.target.value)}>{options(FLAT_POSSESSION_OPTIONS)}</select></label>
          <label className="flat-field"><span>Bathrooms (optional)</span><input type="number" min="0" max="20" step="1" value={values.bathrooms ?? ''} onChange={(event) => update('bathrooms', event.target.value)} placeholder="2" aria-invalid={Boolean(errors.bathrooms)} />{errors.bathrooms && <small>{errors.bathrooms}</small>}</label>
          <label className="flat-field"><span>Balconies (optional)</span><input type="number" min="0" max="20" step="1" value={values.balconyCount ?? ''} onChange={(event) => update('balconyCount', event.target.value)} placeholder="1" aria-invalid={Boolean(errors.balconyCount)} />{errors.balconyCount && <small>{errors.balconyCount}</small>}</label>
          <label className="flat-field flat-field-checkbox"><input type="checkbox" checked={Boolean(values.parkingAvailable)} onChange={(event) => update('parkingAvailable', event.target.checked)} /><span>Parking available</span></label>
          {category === FLAT_LISTING_CATEGORIES.RESALE && <label className="flat-field"><span>Property age in years (optional)</span><input type="number" min="0" max="100" step="1" value={values.propertyAgeYears ?? ''} onChange={(event) => update('propertyAgeYears', event.target.value)} placeholder="5" aria-invalid={Boolean(errors.propertyAgeYears)} />{errors.propertyAgeYears && <small>{errors.propertyAgeYears}</small>}</label>}
          {category === FLAT_LISTING_CATEGORIES.NEW_PROJECT && <>
            <label className="flat-field"><span>Project name <b>*</b></span><input value={values.projectName || ''} maxLength={160} onChange={(event) => update('projectName', event.target.value)} placeholder="Green Heights" aria-invalid={Boolean(errors.projectName)} />{errors.projectName && <small>{errors.projectName}</small>}</label>
            <label className="flat-field"><span>Developer <b>*</b></span><input value={values.developer || ''} maxLength={160} onChange={(event) => update('developer', event.target.value)} placeholder="Developer name" aria-invalid={Boolean(errors.developer)} />{errors.developer && <small>{errors.developer}</small>}</label>
            {values.possessionStatus === 'under_construction' && <label className="flat-field"><span>Expected completion date (optional)</span><input type="date" value={values.expectedCompletionDate || ''} onChange={(event) => update('expectedCompletionDate', event.target.value)} aria-invalid={Boolean(errors.expectedCompletionDate)} />{errors.expectedCompletionDate && <small>{errors.expectedCompletionDate}</small>}</label>}
          </>}
          <fieldset className="flat-field flat-field-wide flat-amenity-fieldset"><legend>Amenities (optional)</legend><div className="flat-amenity-options">{FLAT_AMENITY_OPTIONS.map((amenity) => <label key={amenity}><input type="checkbox" checked={values.amenities.includes(amenity)} disabled={!values.amenities.includes(amenity) && values.amenities.length >= 8} onChange={(event) => { const next = event.target.checked ? [...values.amenities, amenity] : values.amenities.filter((item) => item !== amenity); update('amenities', next); }} /><span>{amenity}</span></label>)}</div><small>Select up to 8 amenities available in this flat or project.</small>{errors.amenities && <small>{errors.amenities}</small>}</fieldset>
          <label className="flat-field flat-field-wide"><span>Description (optional)</span><textarea rows="4" maxLength={4000} value={values.description} onChange={(event) => update('description', event.target.value)} placeholder="Add useful details about the home for buyers." aria-invalid={Boolean(errors.description)} />{errors.description && <small>{errors.description}</small>}<small>{values.description.length}/4,000 characters</small></label>
        </div>
      </section>

      <section className="flat-form-section">
        <div className="flat-form-section-heading"><span>03</span><div><h3>Location</h3><p>Enter the address and pin the flat on the map when you can.</p></div></div>
        <FlatLocationPicker value={values} onChange={updateLocation} />
        <div className="flat-form-grid flat-location-fields">
          <label className="flat-field flat-field-wide"><span>Complete address <b>*</b></span><input value={values.address} maxLength={300} onChange={(event) => update('address', event.target.value)} placeholder="Building, road and nearby landmark in Chakan" aria-invalid={Boolean(errors.address)} />{errors.address && <small>{errors.address}</small>}</label>
          <label className="flat-field"><span>Locality <b>*</b></span><input value={values.locality} maxLength={120} onChange={(event) => update('locality', event.target.value)} placeholder="Chakan" aria-invalid={Boolean(errors.locality)} />{errors.locality && <small>{errors.locality}</small>}</label>
          <label className="flat-field"><span>City <b>*</b></span><input value={values.city} maxLength={100} onChange={(event) => update('city', event.target.value)} placeholder="Pune" aria-invalid={Boolean(errors.city)} />{errors.city && <small>{errors.city}</small>}</label>
          <label className="flat-field"><span>State <b>*</b></span><input value={values.state} maxLength={100} onChange={(event) => update('state', event.target.value)} placeholder="Maharashtra" aria-invalid={Boolean(errors.state)} />{errors.state && <small>{errors.state}</small>}</label>
          {errors.coordinates && <small className="flat-field-error flat-field-wide-error">{errors.coordinates}</small>}
        </div>
      </section>

      <section className="flat-form-section">
        <div className="flat-form-section-heading"><span>04</span><div><h3>Property images</h3><p>Add a clear image of the flat. JPG, PNG, WebP or SVG up to 10 MB each; SVG files are converted for safe storage.</p></div></div>
        <div className="flat-image-toolbar">
          <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/svg+xml,.svg" multiple hidden onChange={handleImageFiles} />
          <button type="button" className="flat-secondary-button" disabled={uploading || values.images.length >= FLAT_MAX_IMAGES} onClick={() => fileInputRef.current?.click()}>
            {uploading ? <LoaderCircle size={17} className="flat-listing-spinner" /> : <Upload size={17} />}
            {uploading ? `Uploading ${Math.round(uploadProgress)}%` : 'Upload images'}
          </button>
          <span>{values.images.length}/{FLAT_MAX_IMAGES} images</span>
        </div>
        {uploading && <div className="flat-upload-progress" role="status"><i style={{ width: `${uploadProgress}%` }} /></div>}
        {uploadError && <p className="flat-form-inline-error" role="alert">{uploadError}</p>}
        {errors.images && <p className="flat-form-inline-error" role="alert">{errors.images}</p>}
        {values.images.length > 0 ? <div className="flat-image-grid">
          {values.images.map((image, index) => <figure key={`${image.storagePath}-${index}`}>
            <img src={image.url} alt={`Flat preview ${index + 1}`} />
            {index === 0 && <figcaption>Cover image</figcaption>}
            <button type="button" aria-label={`Remove image ${index + 1}`} onClick={() => void removeImage(index)}><Trash2 size={16} /></button>
          </figure>)}
        </div> : <button type="button" className="flat-image-dropzone" disabled={uploading} onClick={() => fileInputRef.current?.click()}>
          <span><ImagePlus size={24} /></span><strong>Add your first flat photo</strong><small>Good lighting and clear room photos help buyers compare.</small>
        </button>}
      </section>
    </div>

    {(submitError || saved) && <p className={submitError ? 'flat-form-inline-error' : 'flat-form-inline-success'} role={submitError ? 'alert' : 'status'}>{submitError || (listing && isAdmin ? 'Listing saved.' : savedId ? 'Listing saved and submitted for review.' : 'Listing saved.')}</p>}
    <footer className="flat-listing-form-footer">
      <button type="button" className="flat-secondary-button" onClick={onCancel} disabled={saving || uploading}>Cancel</button>
      <button type="submit" className="flat-primary-button" disabled={saving || uploading}>
        {saving ? <LoaderCircle size={17} className="flat-listing-spinner" /> : listing ? <MapPin size={17} /> : <Plus size={17} />}
        {saving ? 'Saving…' : listing ? 'Save changes for review' : 'Submit flat for review'}
      </button>
    </footer>
  </form>;
}
