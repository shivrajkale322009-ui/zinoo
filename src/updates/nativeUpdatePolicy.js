// Google Play's documented integer statuses. Keep this policy testable without a device.
export function nativeUpdateState(info) {
  if (info?.updateAvailability === 2 || info?.updateAvailability === 3) {
    return info.immediateUpdateAllowed ? 'required' : 'required-store';
  }
  if (info?.installStatus === 11) return 'downloaded';
  if ([1, 2, 3].includes(info?.installStatus)) return 'downloading';
  return 'none';
}
