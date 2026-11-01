import { getProjectCoordinates } from './projectVisibility.js';

/** Build a Google Maps URL only from a property's exact saved coordinates. */
export function getPropertyGoogleMapsUrl(project) {
  const coordinates = getProjectCoordinates(project);
  if (!coordinates) return null;

  const url = new URL('https://www.google.com/maps/search/');
  url.searchParams.set('api', '1');
  url.searchParams.set('query', `${coordinates.lat},${coordinates.lng}`);
  return url.toString();
}
