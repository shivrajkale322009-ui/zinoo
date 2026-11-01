import assert from 'node:assert/strict';
import test from 'node:test';
import { getPropertyGoogleMapsUrl } from './propertyMapLink.js';

test('property map URL uses the exact saved latitude and longitude', () => {
  const url = new URL(getPropertyGoogleMapsUrl({
    name: 'Chavan Park',
    village: 'Chakan',
    latitude: 18.760123,
    longitude: 73.852456
  }));

  assert.equal(url.origin, 'https://www.google.com');
  assert.equal(url.pathname, '/maps/search/');
  assert.equal(url.searchParams.get('api'), '1');
  assert.equal(url.searchParams.get('query'), '18.760123,73.852456');
});

test('property map URL supports the saved nested coordinates shape', () => {
  const url = new URL(getPropertyGoogleMapsUrl({ location: { lat: 18.76, lng: 73.85 } }));
  assert.equal(url.searchParams.get('query'), '18.76,73.85');
});

test('property map URL is unavailable when exact coordinates are missing', () => {
  assert.equal(getPropertyGoogleMapsUrl({ village: 'Chakan', locationLabel: 'Chakan, Pune' }), null);
});
