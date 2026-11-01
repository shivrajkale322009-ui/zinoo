import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { httpsCallable } from 'firebase/functions';
import { auth, functions } from '../firebaseConfig.js';

const DruvioNotifications = registerPlugin('DruvioNotifications');
const ASKED_PERMISSION_KEY = 'druvio-notifications-permission-requested';
const PENDING_PUSH_OPEN_KEY = 'zinoo-pending-push-open';
const SUPPORTED_BUYER_SCREENS = new Set(['home', 'map', 'saved', 'cashback', 'nearby', 'support']);

const debugLog = (message, details) => {
  if (import.meta.env.DEV) console.info(`[Druvio FCM] ${message}`, details || '');
};

const screenFromUrl = (url) => {
  if (!url) return 'home';
  try {
    const parsed = new URL(url);
    const queryScreen = parsed.searchParams.get('screen');
    const pathScreen = parsed.pathname.split('/').filter(Boolean).at(-1);
    const screen = String(queryScreen || pathScreen || 'home').toLowerCase();
    return SUPPORTED_BUYER_SCREENS.has(screen) ? screen : 'home';
  } catch {
    return 'home';
  }
};

const handleNotificationUrl = (url, source) => {
  const screen = screenFromUrl(url);
  window.sessionStorage.setItem('flinokBuyerDestination', screen);
  window.dispatchEvent(new CustomEvent('druvio:notification-navigation', { detail: { screen } }));
  try {
    const campaignId = new URL(url).searchParams.get('campaignId');
    if (campaignId) {
      window.sessionStorage.setItem(PENDING_PUSH_OPEN_KEY, campaignId);
      void trackPendingPushOpen();
    }
  } catch { /* Invalid or non-campaign deep links still navigate as before. */ }
  debugLog('Notification tap/deep-link handled.', { source, screen });
};

export const syncBuyerPushDevice = async (savedProjectIds = []) => {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android' || !auth.currentUser) return;
  const permission = await DruvioNotifications.checkPermissions();
  if (permission.notifications !== 'granted') return;
  const { token } = await DruvioNotifications.getRegistrationToken();
  if (!token) return;
  const register = httpsCallable(functions, 'registerBuyerPushDevice');
  await register({ token, savedProjectIds: [...new Set(savedProjectIds)].slice(-100) });
  debugLog('Signed-in Android install registered for audience targeting.');
};

export const unregisterBuyerPushDevice = async () => {
  if (typeof window !== 'undefined') {
    try { window.sessionStorage.removeItem(PENDING_PUSH_OPEN_KEY); } catch { /* Continue sign-out if storage is restricted. */ }
  }
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android' || !auth.currentUser) return;
  try {
    const { token } = await DruvioNotifications.getRegistrationToken();
    if (!token) return;
    const unregister = httpsCallable(functions, 'unregisterBuyerPushDevice');
    await unregister({ token });
    debugLog('Android install removed from targeted audiences.');
  } catch (error) {
    console.warn('[Druvio FCM] Could not remove the signed-in device registration.', error);
  }
};

export const trackPendingPushOpen = async () => {
  if (!auth.currentUser || typeof window === 'undefined') return;
  const campaignId = window.sessionStorage.getItem(PENDING_PUSH_OPEN_KEY);
  if (!campaignId) return;
  try {
    const recordOpen = httpsCallable(functions, 'recordBuyerPushOpen');
    await recordOpen({ campaignId });
    window.sessionStorage.removeItem(PENDING_PUSH_OPEN_KEY);
  } catch (error) {
    debugLog('Notification open will remain queued until the next signed-in app start.', { code: error?.code });
  }
};

export const initializeNotificationTapHandling = async () => {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
  debugLog('Native FCM tap handling initialized.');
  await CapacitorApp.addListener('appUrlOpen', ({ url }) => handleNotificationUrl(url, 'appUrlOpen'));
  const launch = await CapacitorApp.getLaunchUrl().catch(() => null);
  if (launch?.url) handleNotificationUrl(launch.url, 'coldLaunch');
};

export const requestNotificationPermissionOnce = async () => {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return;
  const current = await DruvioNotifications.checkPermissions();
  if (current.notifications === 'granted') {
    debugLog('Notification permission already granted.');
    return;
  }
  if (window.localStorage.getItem(ASKED_PERMISSION_KEY)) {
    debugLog('Notification permission was previously declined; no repeat prompt shown.');
    return;
  }
  window.localStorage.setItem(ASKED_PERMISSION_KEY, 'true');
  const result = await DruvioNotifications.requestPermissions();
  debugLog('Notification permission request completed.', { status: result.notifications });
};
