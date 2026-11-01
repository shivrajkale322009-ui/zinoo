export const canOpenNativeShareSheet = () => (
  typeof window !== 'undefined'
  && typeof navigator !== 'undefined'
  && typeof navigator.share === 'function'
  && window.matchMedia('(min-width: 769px) and (pointer: fine)').matches
);

export async function copyLinkToClipboard(url) {
  const link = String(url || '').trim();
  if (!link) throw new Error('A link is required to copy.');

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(link);
    return;
  }

  const input = document.createElement('textarea');
  input.value = link;
  input.setAttribute('readonly', '');
  input.style.position = 'fixed';
  input.style.opacity = '0';
  document.body.appendChild(input);
  input.select();
  const copied = document.execCommand('copy');
  input.remove();
  if (!copied) throw new Error('The link could not be copied.');
}
