import { normalizeProjectPolygon } from '../utils/projectGeometry';

const escapeXml = (value) => String(value ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&apos;');

const toKmlCoordinates = (points) => {
  const closed = points.length > 1
    && points[0].lat === points[points.length - 1].lat
    && points[0].lng === points[points.length - 1].lng
    ? points
    : [...points, points[0]];
  return closed.map(({ lat, lng }) => `${lng},${lat},0`).join(' ');
};

export function createProjectsKml(projects = []) {
  const placemarks = projects.flatMap((project) => {
    const points = normalizeProjectPolygon(project?.layoutPolygon);
    if (points.length < 3) return [];
    const name = escapeXml(project.name || project.projectName || 'Project layout');
    const description = escapeXml(project.completeAddress || project.address || '');
    return [`<Placemark><name>${name}</name>${description ? `<description>${description}</description>` : ''}<Polygon><outerBoundaryIs><LinearRing><coordinates>${toKmlCoordinates(points)}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`];
  });

  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Project layouts</name>${placemarks.join('')}</Document></kml>`;
}

export function downloadProjectsKml(projects = [], filename = 'project-layouts.kml') {
  const kml = createProjectsKml(projects);
  const url = URL.createObjectURL(new Blob([kml], { type: 'application/vnd.google-earth.kml+xml;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  return kml;
}
