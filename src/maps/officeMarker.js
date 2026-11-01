export function createOfficeMarkerContent() {
  const content = document.createElement('div');
  content.className = 'zinoo-office-map-marker';
  content.setAttribute('aria-hidden', 'true');

  const label = document.createElement('span');
  label.className = 'zinoo-office-map-marker-label';
  label.textContent = 'Office';

  const pointer = document.createElement('span');
  pointer.className = 'zinoo-office-map-marker-pointer';
  content.append(label, pointer);
  return content;
}
