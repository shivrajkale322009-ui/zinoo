import { signOut } from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { Capacitor } from '@capacitor/core';
import { FirebaseAuthentication } from '@capacitor-firebase/authentication';
import { auth, functions } from '../firebaseConfig.js';
import { clearAuthDiagnostics } from '../utils/authDiagnostics.js';
import { unregisterBuyerPushDevice } from './pushNotifications.js';

export const MANAGED_SELLER_CONTEXT_KEY = 'flinok-managed-seller-context';

const PROFILE_CACHE_PREFIX = 'flinok:startup:profile:';
const PENDING_PROPERTY_INTENT_KEY = 'flinokPendingPropertyIntent';
let nativeAuthSyncState = { uid: '', promise: null };

const clearAuthSessionStorage = (uid) => {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(MANAGED_SELLER_CONTEXT_KEY);
    window.sessionStorage.removeItem(PENDING_PROPERTY_INTENT_KEY);
  } catch {
    // Restricted storage must not prevent Firebase sign-out.
  }
  try {
    if (uid) window.localStorage.removeItem(`${PROFILE_CACHE_PREFIX}${uid}`);
  } catch {
    // Restricted storage must not prevent Firebase sign-out.
  }
  clearAuthDiagnostics();
};

export const logoutUser = async ({ uid = auth.currentUser?.uid } = {}) => {
  await unregisterBuyerPushDevice();
  clearAuthSessionStorage(uid);
  const signOutNative = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('FirebaseAuthentication')
    ? FirebaseAuthentication.signOut()
    : Promise.resolve();
  await signOut(auth);
  await signOutNative;
};

export const syncNativeAuthSession = async (user = auth.currentUser) => {
  if (!Capacitor.isNativePlatform()) return;
  if (!Capacitor.isPluginAvailable('FirebaseAuthentication')) {
    console.warn('Native authentication is unavailable on this platform.');
    return;
  }

  const uid = user?.uid;
  if (!uid) {
    console.warn('No authenticated user session to sync to native dialer.');
    return;
  }
  if (nativeAuthSyncState.uid === uid && nativeAuthSyncState.promise) return nativeAuthSyncState.promise;

  const promise = (async () => {
    try {
      const nativeSession = await FirebaseAuthentication.getCurrentUser();
      if (nativeSession?.user?.uid === uid || auth.currentUser?.uid !== uid) return;

      const { data } = await httpsCallable(functions, 'createNativeAuthSessionToken')();
      if (auth.currentUser?.uid !== uid) return;
      if (typeof data?.customToken !== 'string' || !data.customToken) {
        console.warn('Native auth custom token was empty.');
        return;
      }

      await FirebaseAuthentication.signInWithCustomToken({ token: data.customToken, skipNativeAuth: false });
      const signedInNativeSession = await FirebaseAuthentication.getCurrentUser();
      if (signedInNativeSession?.user?.uid !== uid) {
        console.warn('Native dialer auth session has not yet aligned with account.');
      }
    } catch (err) {
      console.warn('Could not sync native auth session (non-blocking):', err?.message || err);
    }
  })();

  const state = { uid, promise };
  nativeAuthSyncState = state;
  try {
    return await promise;
  } finally {
    if (nativeAuthSyncState === state) nativeAuthSyncState = { uid: '', promise: null };
  }
};
