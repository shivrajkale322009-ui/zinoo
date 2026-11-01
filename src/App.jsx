import React, { useContext, useEffect, useRef, useState, useCallback, lazy, Suspense, startTransition } from 'react';
import { getRedirectResult, onAuthStateChanged } from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { httpsCallable } from 'firebase/functions';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where
} from 'firebase/firestore';
import BuyerErrorBoundary from './components/BuyerErrorBoundary';
import { scopedCashbacks } from './utils/cashbackAccess';
import { auth, db, functions, firebaseProjectId } from './firebaseConfig';
import {
  canAccessView,
  getDefaultView,
  isApprovedSellerAccount,
  normalizePermissions
} from './utils/permissions';
import { PROPERTY_STATUS } from './utils/projectVisibility';
import ThemeContext from './components/ThemeProvider';
import { readStartupCache, scheduleIdleWork, writeStartupCache } from './utils/startupCache';
import { ensureUserDoc } from './utils/authUser';
import { authTrace, sanitizeAuthDiagnosticMessage } from './utils/authDiagnostics';
import { applyApplicationSeoState } from './utils/seoMetadata';
import { getProjectRoutePath, getProjectRouteSlug } from './utils/projectRoute';
import { getFlatListingRouteId } from './utils/flatListings';
import { createFlatListing } from './services/flatListingService';
import { trackLead } from './utils/metaPixel';
import { requestNotificationPermissionOnce, syncBuyerPushDevice, trackPendingPushOpen } from './services/pushNotifications';
import { logoutUser, MANAGED_SELLER_CONTEXT_KEY, syncNativeAuthSession } from './services/authSessionService';
import timeTrackingService from './services/timeTrackingService';
import UpdateReady from './updates/UpdateReady';
import NativeUpdateNotice from './updates/NativeUpdateNotice';
import ElapsedCounter from './components/ElapsedCounter';

const BuyerApp = lazy(() => import('./components/BuyerApp'));
const SellerDashboard = lazy(() => import('./components/SellerDashboard'));
const FinanceWorkspace = lazy(() => import('./components/Finance/FinanceWorkspace'));
const AdminPanel = lazy(() => import('./components/AdminPanel'));
const LoginScreen = lazy(() => import('./components/LoginScreen'));
const ProfileDropdown = lazy(() => import('./components/ProfileDropdown'));
const NotificationCenter = lazy(() => import('./components/NotificationCenter'));

const isNativePlatform = Capacitor.isNativePlatform();
const markStartup = (name) => {
  if (typeof performance !== 'undefined' && typeof performance.mark === 'function') {
    performance.mark(`zinoo:${name}`);
  }
};

function StartupLoading() {
  if (!isNativePlatform) return null;

  return (
    <div className="zinoo-splash-stage" role="status" aria-label="Loading Zinoo">
      <div className="zinoo-splash-stage-inner">
        <img src="/zinoo-splash.png" className="zinoo-splash-img" alt="Zinoo Loading Screen" />
        <div className="progress-shimmer-overlay" aria-hidden="true">
          <div className="progress-shimmer-beam" />
        </div>
      </div>
    </div>
  );
}

function LaunchSplash() {
  return (
    <div className="zinoo-splash-stage" role="status" aria-label="Zinoo is starting">
      <div className="zinoo-splash-stage-inner">
        <img src="/zinoo-splash.png" className="zinoo-splash-img" alt="Zinoo Loading Screen" />
        <div className="progress-shimmer-overlay" aria-hidden="true">
          <div className="progress-shimmer-beam" />
        </div>
      </div>
    </div>
  );
}

const collections = ['projects', 'leads', 'visits', 'cashbacks', 'notifications'];
const asBuyerProject = (project, id = project?.projectId) => ({
  ...project,
  id: project?.projectId || id,
  name: project?.projectName || project?.name,
  priceFrom: project?.startingPrice,
  minimumPlotArea: project?.plotAreaMinSqFt,
  maximumPlotArea: project?.plotAreaMaxSqFt,
  thumbnail: project?.primaryImage,
  heroImage: project?.primaryImage,
  contactNumber: project?.publicContactNumber || '',
  images: project?.galleryImages || [],
  documents: (project?.publicDocuments || []).map((document) => ({
    ...document, displayName: document.title, downloadURL: document.url,
    enabled: true, verified: true, showOnDetails: true
  }))
});
let googleRedirectResultPromise = null;
const getGoogleRedirectResultOnce = () => {
  if (!googleRedirectResultPromise) {
    // Authentication completion must not depend on Firestore profile access.
    authTrace('getRedirectResult started', {
      origin: window.location.origin,
      pathname: window.location.pathname,
      authDomain: auth.config.authDomain,
      currentUserPresent: Boolean(auth.currentUser)
    });
    googleRedirectResultPromise = getRedirectResult(auth)
      .then((result) => {
        authTrace('getRedirectResult resolved', {
          redirectResultExists: Boolean(result),
          redirectUserExists: Boolean(result?.user),
          redirectProvider: result?.providerId || result?.user?.providerData?.[0]?.providerId || null,
          currentUserPresent: Boolean(auth.currentUser)
        });
        return result;
      })
      .catch((error) => {
        authTrace('getRedirectResult ERROR', {
          code: error?.code || 'unknown',
          message: sanitizeAuthDiagnosticMessage(error?.message),
          currentUserPresent: Boolean(auth.currentUser)
        });
        throw error;
      });
  }
  return googleRedirectResultPromise;
};
function App() {
  const [launchSplashVisible, setLaunchSplashVisible] = useState(isNativePlatform);
  const { isDarkMode, toggleTheme } = useContext(ThemeContext);
  const [user, setUser] = useState(null);
  const [profileData, setProfileData] = useState(null);
  const [permissions, setPermissions] = useState(null);
  const [currentView, setCurrentView] = useState('buyer'); // 'buyer', 'seller', 'admin'
  const [selectedSeller, setSelectedSeller] = useState(null);
  const [error, setError] = useState('');
  const [authReady, setAuthReady] = useState(false);
  const [profileStatus, setProfileStatus] = useState('idle');
  const [profileRetryNonce, setProfileRetryNonce] = useState(0);
  const [showLogin, setShowLogin] = useState(false);
  const [pendingLead, setPendingLead] = useState(null);
  const [publicProjects, setPublicProjects] = useState(() => readStartupCache('public-projects', []));
  const [publicProjectsReady, setPublicProjectsReady] = useState(false);
  const [publicProjectsError, setPublicProjectsError] = useState('');
  const [publicProjectsRetryNonce, setPublicProjectsRetryNonce] = useState(0);
  const [publicOfficeLocations, setPublicOfficeLocations] = useState(() => {
    const cachedOffices = readStartupCache('public-office-locations', []);
    return Array.isArray(cachedOffices) ? cachedOffices : [];
  });
  const [routePathname, setRoutePathname] = useState(() => window.location.pathname);
  const [routeProject, setRouteProject] = useState(null);
  const [routeProjectStatus, setRouteProjectStatus] = useState('idle');
  const [deletionNotice, setDeletionNotice] = useState('');
  const [adminPageMeta, setAdminPageMeta] = useState({ title: 'Dashboard', description: 'Review pending work and monitor the marketplace.' });
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [collectionReady, setCollectionReady] = useState({ projects: false, leads: false, visits: false, cashbacks: false, notifications: false });
  const [projectDataError, setProjectDataError] = useState('');
  const [projectDataRetryNonce, setProjectDataRetryNonce] = useState(0);
  const [data, setData] = useState(() => ({
    projects: readStartupCache('projects', []),
    leads: [], visits: [], cashbacks: [], notifications: []
  }));
  const retryPublicProjects = () => {
    setPublicProjectsError('');
    setPublicProjectsReady(false);
    setPublicProjectsRetryNonce((current) => current + 1);
  };
  const retryProjectData = () => {
    setProjectDataError('');
    setCollectionReady((current) => ({ ...current, projects: false }));
    setProjectDataRetryNonce((current) => current + 1);
  };
  const restoredManagedSellerRef = useRef(false);
  const pendingLeadSubmissionRef = useRef(false);

  useEffect(() => {
    if (!isNativePlatform) return undefined;
    const timer = window.setTimeout(() => {
      setLaunchSplashVisible(false);
      markStartup('native-splash-dismissed');
    }, 650);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    // Map is the first buyer screen. Start its code and Google Maps API while
    // authentication and profile setup run, rather than waiting for them to
    // finish before beginning the map download.
    let cancelled = false;
    void Promise.all([
      import('./components/map/InteractiveMap'),
      import('./maps/googleMaps').then(({ loadGoogleMaps }) => loadGoogleMaps())
    ]).then(() => {
      if (!cancelled) markStartup('maps-api-ready');
    }).catch(() => {
      // MapScreen presents the existing user-facing map error when needed.
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const online = () => setIsOnline(true);
    const offline = () => setIsOnline(false);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, []);

  useEffect(() => {
    // Track screen changes based on route
    const pathname = window.location.pathname;
    let screenName = 'unknown';
    
    if (pathname.startsWith('/admin')) {
      screenName = 'admin_panel';
      if (pathname.includes('/leads')) screenName = 'admin_leads_crm';
      else if (pathname.includes('/properties')) screenName = 'admin_properties';
      else if (pathname.includes('/sellers')) screenName = 'admin_sellers';
      else if (pathname.includes('/buyers')) screenName = 'admin_buyers';
      else if (pathname.includes('/weekly_outcomes')) screenName = 'admin_weekly_outcomes';
    } else if (pathname.startsWith('/seller')) {
      screenName = 'seller_dashboard';
    } else if (pathname.startsWith('/property/')) {
      screenName = 'property_details';
    } else if (pathname === '/') {
      screenName = 'buyer_home';
    } else if (pathname.includes('/map')) {
      screenName = 'buyer_map';
    } else if (pathname.includes('/saved')) {
      screenName = 'buyer_saved';
    } else if (pathname.includes('/support')) {
      screenName = 'buyer_support';
    }
    
    timeTrackingService.trackScreen(screenName);
  }, [routePathname]);

  const routeSlug = getProjectRouteSlug(routePathname);
  const routeFlatId = getFlatListingRouteId(routePathname);
  useEffect(() => {
    const onPopState = () => setRoutePathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateProjectRoute = useCallback((project, { replace = false } = {}) => {
    const path = project ? getProjectRoutePath(project) : '/';
    if (!path) return;
    if (window.location.pathname !== path) {
      window.history[replace ? 'replaceState' : 'pushState']({}, '', path);
    }
    setRoutePathname(path);
  }, []);

  const navigateFlatRoute = useCallback((listingId = '') => {
    const path = listingId === null ? '/' : listingId ? `/flats/${encodeURIComponent(listingId)}` : '/flats';
    if (window.location.pathname !== path) window.history.pushState({}, '', path);
    setRoutePathname(path);
  }, []);

  useEffect(() => {
    if (!routeSlug) {
      setRouteProject(null);
      setRouteProjectStatus('idle');
      return undefined;
    }
    let active = true;
    setRouteProject(null);
    setRouteProjectStatus('loading');
    const unsubscribe = onSnapshot(query(
      collection(db, 'publicProjects'),
      where('slug', '==', routeSlug),
      where('publicVisibility', '==', true),
      where('status', '==', PROPERTY_STATUS.ACTIVE),
      limit(1)
    ), (snapshot) => {
        if (!active) return;
        if (snapshot.empty) {
          setRouteProjectStatus('not-found');
          return;
        }
        setRouteProject(asBuyerProject(snapshot.docs[0].data(), snapshot.docs[0].id));
        setRouteProjectStatus('ready');
      }, (routeError) => {
        console.error('[Zinoo Route] Public project lookup failed.', routeError);
        if (active) setRouteProjectStatus('error');
      });
    return () => { active = false; unsubscribe(); };
  }, [routeSlug]);

  useEffect(() => {
    if (!authReady || !user) return;
    let active = true;
    const syncSignedInDevice = async () => {
      try {
        await requestNotificationPermissionOnce();
        if (!active) return;
        let savedProjectIds = [];
        try {
          const saved = JSON.parse(window.localStorage.getItem(`saved-projects:${user.uid}`) || '[]');
          if (Array.isArray(saved)) savedProjectIds = saved.filter((id) => typeof id === 'string');
        } catch { /* A damaged local preference cache must not block notification setup. */ }
        await syncBuyerPushDevice(savedProjectIds);
        await trackPendingPushOpen();
      } catch (permissionError) {
        if (import.meta.env.DEV) console.error('[Druvio FCM] Notification setup failed.', permissionError);
      }
    };
    void syncSignedInDevice();
    return () => { active = false; };
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !user || profileStatus !== 'ready' || !pendingLead || pendingLeadSubmissionRef.current) return;
    pendingLeadSubmissionRef.current = true;
    const lead = pendingLead;

    addDoc(collection(db, 'leads'), {
      createdBy: user.uid,
      name: lead.name,
      phone: lead.phone,
      stage: lead.action || 'View Property Details',
      date: new Date().toISOString().split('T')[0],
      project: lead.project || '',
      projectId: lead.projectId || '',
      projectOwnerId: lead.projectOwnerId || '',
      source: 'public-landing',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    }).then(() => {
      trackLead({
        project: { id: lead.projectId, name: lead.project },
        leadType: 'project_enquiry'
      });
      window.sessionStorage.setItem('flinokPendingPropertyIntent', JSON.stringify(lead));
      setPendingLead(null);
      setShowLogin(false);
    }).catch((leadError) => {
      console.error('Unable to complete pending lead after sign-in', leadError);
      setError('You are signed in, but your enquiry could not be submitted. Please try again.');
    }).finally(() => {
      pendingLeadSubmissionRef.current = false;
    });
  }, [authReady, user, profileStatus, pendingLead]);

  const handleViewChange = useCallback((nextView) => {
    if (!permissions) return;
    const resolvedView = (nextView === 'finance' && Boolean(user?.uid)) || canAccessView(permissions, nextView)
      ? nextView
      : getDefaultView(permissions);

    // These views are code-split. Keep the current screen interactive until a
    // requested chunk has loaded instead of synchronously suspending on a click.
    startTransition(() => {
      setCurrentView(resolvedView);
      if (resolvedView !== 'seller') setSelectedSeller(null);
    });
    if (resolvedView !== 'seller') window.sessionStorage.removeItem(MANAGED_SELLER_CONTEXT_KEY);
  }, [permissions, user]);

  const handleAccountDeleted = useCallback((message) => {
    setDeletionNotice(message || 'Your account and associated data have been permanently deleted.');
    setUser(null);
    setProfileData(null);
    setPermissions(null);
    setSelectedSeller(null);
    setShowLogin(false);
    window.sessionStorage.removeItem(MANAGED_SELLER_CONTEXT_KEY);
  }, []);

  useEffect(() => {
    if (restoredManagedSellerRef.current || !user || !permissions?.admin || selectedSeller) return;
    restoredManagedSellerRef.current = true;
    const stored = window.sessionStorage.getItem(MANAGED_SELLER_CONTEXT_KEY);
    if (!stored) return;
    let context;
    try { context = JSON.parse(stored); } catch { window.sessionStorage.removeItem(MANAGED_SELLER_CONTEXT_KEY); return; }
    if (!context?.sellerUid || context.enteredByAdminUid !== user.uid) {
      window.sessionStorage.removeItem(MANAGED_SELLER_CONTEXT_KEY);
      return;
    }
    getDoc(doc(db, 'users', context.sellerUid)).then((snapshot) => {
      const seller = snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
      if (!isApprovedSellerAccount(seller)) {
        window.sessionStorage.removeItem(MANAGED_SELLER_CONTEXT_KEY);
        return;
      }
      setSelectedSeller({ ...seller, uid: seller.uid || seller.id, initialSellerTab: context.initialSellerTab || 'listings' });
      setCurrentView('seller');
    }).catch(() => window.sessionStorage.removeItem(MANAGED_SELLER_CONTEXT_KEY));
  }, [user, permissions, selectedSeller]);

  useEffect(() => {
    let disposed = false;

    authTrace('page loaded after OAuth / Auth bootstrap started', {
      platform: Capacitor.getPlatform(),
      origin: window.location.origin,
      pathname: window.location.pathname,
      authDomain: auth.config.authDomain,
      currentUserPresent: Boolean(auth.currentUser),
      redirectPending: !Capacitor.isNativePlatform(),
      requestedPersistence: ['indexedDB', 'localStorage']
    });

    const unsubscribeAuth = onAuthStateChanged(auth, (nextUser) => {
      authTrace('AUTH_STATE_CHANGED', {
        flow: 'session',
        sdk: 'firebase/auth',
        authenticated: Boolean(nextUser),
        uidPresent: Boolean(nextUser?.uid)
      });
      authTrace('authStateChanged', {
        userPresent: Boolean(nextUser),
        uidPresent: Boolean(nextUser?.uid),
        providerIds: nextUser?.providerData?.map((provider) => provider.providerId) || [],
        currentUserPresent: Boolean(auth.currentUser),
        authoritativeAuthState: nextUser ? 'authenticated' : 'unauthenticated'
      });
      if (import.meta.env.DEV) {
        console.info('[Zinoo Auth] Auth state resolved', {
          authenticated: Boolean(nextUser),
          providerIds: nextUser?.providerData?.map((provider) => provider.providerId) || [],
          authLoading: false,
          path: window.location.pathname,
          routeDecision: nextUser ? 'authenticated-app' : 'public-home'
        });
      }
      if (!disposed) setAuthReady(true);
      markStartup('auth-resolved');
      setUser(nextUser);
      if (nextUser && Capacitor.isNativePlatform()) {
        void syncNativeAuthSession(nextUser).catch((syncError) => {
          console.error('[Zinoo Auth] Native session sync failed', {
            code: syncError?.code || 'unknown',
            message: syncError?.message || 'The native dialer session could not be prepared.'
          });
        });
      }
      if (nextUser) {
        timeTrackingService.setUserId(nextUser.uid);
      }
      if (!nextUser) {
        setShowLogin(false);
        setProfileData(null);
        setPermissions(null);
        setProfileStatus('idle');
        setCurrentView('buyer');
        setSelectedSeller(null);
        return;
      }
      setProfileData(null);
      setPermissions(null);
      setProfileStatus('provisioning');
      setSelectedSeller(null);
      setError('');
    });

    if (!Capacitor.isNativePlatform()) {
      getGoogleRedirectResultOnce()
        .then((result) => {
          if (disposed) return;
          authTrace('redirect result applied to bootstrap', {
            redirectResultExists: Boolean(result),
            redirectUserExists: Boolean(result?.user),
            currentUserPresent: Boolean(auth.currentUser),
            authority: 'onAuthStateChanged'
          });
          if (import.meta.env.DEV) {
            console.info('[Zinoo Auth] Google redirect result', {
              path: window.location.pathname,
              authenticatedResult: Boolean(result?.user),
              currentUserPresent: Boolean(auth.currentUser),
              providerIds: result?.user?.providerData?.map((provider) => provider.providerId) || [],
              redirectResultExists: Boolean(result?.user),
              routeDecision: result?.user ? 'authenticated-app' : 'auth-state'
            });
          }
        })
        .catch((redirectError) => {
          if (disposed) return;
          console.error('[Zinoo Auth] Google redirect sign-in failed', {
            code: redirectError?.code,
            message: redirectError?.message,
            method: 'redirect',
            phase: 'redirect-result',
            origin: window.location.origin
          });
          setError('Google sign-in could not be completed. Please try again.');
        })
        .finally(() => {
          authTrace('redirect bootstrap settled', {
            currentUserPresent: Boolean(auth.currentUser),
            authority: 'onAuthStateChanged'
          });
          if (import.meta.env.DEV) {
            console.info('[Zinoo Auth] Redirect bootstrap settled', {
              currentUserPresent: Boolean(auth.currentUser),
              finalDecisionOwnedBy: 'onAuthStateChanged'
            });
          }
        });
    }

    return () => {
      disposed = true;
      unsubscribeAuth();
    };
  }, []);

  useEffect(() => {
    if (!authReady || !user) return undefined;
    let disposed = false;
    let unsubscribeProfile = null;
    let profileLoadTimer = null;
    let serverProfileFetch = null;
    let initialViewAssigned = false;

    const clearProfileLoadTimer = () => {
      if (profileLoadTimer) window.clearTimeout(profileLoadTimer);
      profileLoadTimer = null;
    };
    const failProfile = (message, profileError = null) => {
      if (disposed) return;
      clearProfileLoadTimer();
      if (unsubscribeProfile) unsubscribeProfile();
      unsubscribeProfile = null;
      setProfileData(null);
      setPermissions(null);
      setSelectedSeller(null);
      setProfileStatus('error');
      setError(message);
      if (profileError) console.error('PROFILE SESSION FAILED', profileError);
    };
    const applyProfile = (profile) => {
      if (disposed) return;
      if (!profile.exists()) {
        failProfile('Your Zinoo profile is unavailable. Retry loading it or sign out.');
        return;
      }
      try {
        clearProfileLoadTimer();
        const nextProfileData = profile.data() || {};
        const userPermissions = normalizePermissions(nextProfileData);
        if (import.meta.env.DEV) {
          console.info('[Zinoo Auth] authenticated profile ready', {
            authenticated: true,
            role: userPermissions.admin ? 'admin' : userPermissions.seller ? 'seller' : 'buyer',
            projectId: firebaseProjectId,
            fromCache: profile.metadata?.fromCache ?? false
          });
        }
        setProfileData(nextProfileData);
        setPermissions(userPermissions);
        const openAdminOnLogin = userPermissions.admin && !initialViewAssigned;
        initialViewAssigned = true;
        setCurrentView((current) => {
          if (openAdminOnLogin || (userPermissions.admin && typeof window !== 'undefined' && window.location.pathname.startsWith('/admin'))) {
            return 'admin';
          }
          return canAccessView(userPermissions, current) ? current : getDefaultView(userPermissions);
        });
        if (!userPermissions.admin && !userPermissions.seller) setSelectedSeller(null);
        setProfileStatus('ready');
        setError('');
      } catch (profileError) {
        failProfile('We could not process your Zinoo profile. Retry loading it or sign out.', profileError);
      }
    };

    const startProfileSession = async () => {
      setProfileData(null);
      setPermissions(null);
      setSelectedSeller(null);
      setProfileStatus('provisioning');
      setError('');
      try {
        await ensureUserDoc(db, user);
      } catch (profileError) {
        authTrace('ensureUserDoc ERROR', {
          userPresent: true,
          uidPresent: Boolean(user.uid),
          code: profileError?.code || 'unknown',
          message: sanitizeAuthDiagnosticMessage(profileError?.message)
        });
        failProfile('You are signed in, but your Zinoo profile could not be prepared. Retry or sign out.', profileError);
        return;
      }
      if (disposed) return;

      setProfileStatus('loading');
      profileLoadTimer = window.setTimeout(() => {
        failProfile('Your Zinoo profile took too long to load. Retry or sign out.');
      }, 12000);
      unsubscribeProfile = onSnapshot(
        doc(db, 'users', user.uid),
        (profile) => {
          if (profile.exists() || !profile.metadata.fromCache) {
            applyProfile(profile);
            return;
          }
          if (!serverProfileFetch) {
            serverProfileFetch = getDocFromServer(doc(db, 'users', user.uid))
              .then(applyProfile)
              .catch((profileError) => failProfile('We could not load your Zinoo profile. Retry or sign out.', profileError));
          }
        },
        (profileError) => failProfile('We could not load your Zinoo profile. Retry or sign out.', profileError)
      );
    };

    void startProfileSession();
    return () => {
      disposed = true;
      clearProfileLoadTimer();
      if (unsubscribeProfile) unsubscribeProfile();
    };
  }, [authReady, user, profileRetryNonce]);

  useEffect(() => {
    if (!authReady) return undefined;
    setPublicProjectsError('');
    setPublicProjectsReady(false);
    const publicProjectsQuery = query(
      collection(db, 'publicProjects'),
      where('publicVisibility', '==', true),
      where('status', '==', PROPERTY_STATUS.ACTIVE)
    );
    return onSnapshot(publicProjectsQuery, (snapshot) => {
      const projects = snapshot.docs.map((item) => {
        const project = item.data();
        return {
          ...asBuyerProject(project, item.id)
        };
      });
      setPublicProjects(projects);
      setPublicProjectsReady(true);
      setPublicProjectsError('');
      if (import.meta.env.DEV) {
        console.info('[Zinoo Buyer Projects] public snapshot received', {
          snapshotCount: snapshot.size,
          mappedCount: projects.length,
          activeCount: projects.filter((project) => project.status === PROPERTY_STATUS.ACTIVE).length,
          cacheUpdatedAt: new Date().toISOString()
        });
      }
      markStartup('public-projects-ready');
      writeStartupCache('public-projects', projects);
    }, (publicProjectsError) => {
      console.error('[Zinoo Firestore] public project listener failed', publicProjectsError);
      setPublicProjectsReady(true);
      setPublicProjectsError(navigator.onLine
        ? 'We couldn’t load live properties. Check your connection and try again.'
        : 'You appear to be offline. Reconnect and try loading properties again.');
    });
  }, [authReady, user, publicProjectsRetryNonce]);

  useEffect(() => onSnapshot(collection(db, 'publicOfficeLocations'), (snapshot) => {
    const locations = snapshot.docs.map((item) => {
      const office = item.data();
      return {
        id: item.id,
        latitude: office.latitude,
        longitude: office.longitude,
        ...(typeof office.address === 'string' && office.address.trim() ? { address: office.address } : {})
      };
    }).filter((office) => (
      typeof office.latitude === 'number' && Number.isFinite(office.latitude)
      && office.latitude >= -90 && office.latitude <= 90
      && typeof office.longitude === 'number' && Number.isFinite(office.longitude)
      && office.longitude >= -180 && office.longitude <= 180
    ));
    setPublicOfficeLocations(locations);
    writeStartupCache('public-office-locations', locations);
  }, (publicOfficesError) => {
    console.error('[Zinoo Firestore] public office location listener failed', publicOfficesError);
  }), []);

  useEffect(() => {
    if (!authReady) return;
    applyApplicationSeoState({
      isPublicPage: Boolean(routeSlug) || (!user && !showLogin),
      project: routeProject,
      projectSlug: routeSlug
    });
  }, [authReady, routeProject, routeSlug, user, showLogin]);

  useEffect(() => {
    authTrace('routing state', {
      authReady,
      userPresent: Boolean(user),
      showLogin,
      profileReady: Boolean(profileData),
      permissionsReady: Boolean(permissions),
      currentUserPresent: Boolean(auth.currentUser),
      finalComponent: !authReady
        ? 'AUTH_LOADING'
        : user
          ? 'AUTHENTICATED_APP'
          : showLogin
            ? 'LOGIN_SCREEN'
            : 'GUEST_BUYER_APP'
    });
  }, [authReady, user, showLogin, profileData, permissions]);

  useEffect(() => {
    if (!authReady || !user || !permissions || auth.currentUser?.uid !== user.uid) return undefined;
    setProjectDataError('');

    const sourceFor = (name) => {
      const ref = collection(db, name);

      // Admin inspecting an existing seller workspace.
      if (permissions.admin && currentView === 'seller' && selectedSeller) {
        if (name === 'projects') return query(ref, where('ownerId', '==', selectedSeller.id));
        if (name === 'leads' || name === 'visits' || name === 'cashbacks') return query(ref, where('projectOwnerId', '==', selectedSeller.id));
        return ref;
      }

      // Primary admin view keeps global access.
      if (permissions.admin && currentView === 'admin') {
        // The lead directory, totals, and import deduplication need the full live list.
        if (name === 'notifications') return query(ref, where('recipientId', 'in', [user.uid, 'admins']), limit(500));
        return name === 'leads' ? ref : query(ref, limit(500));
      }

      // Finance CRM owns its own separately authorized collections. Retain
      // only the signed-in account's notification subscription here.
      if (currentView === 'finance') {
        if (name === 'notifications') return query(ref, where('recipientId', '==', user.uid));
        return query(ref, where('createdBy', '==', user.uid));
      }

      // Buyer mode reuses the existing buyer app with active listings plus the
      // signed-in account's own activity records.
      if (currentView === 'buyer') {
        if (name === 'projects') return query(ref, where('status', '==', PROPERTY_STATUS.ACTIVE));
        if (name === 'notifications') return query(ref, where('recipientId', '==', user.uid));
        return query(ref, where('createdBy', '==', user.uid));
      }

      // Seller view
      if (currentView === 'seller') {
        if (name === 'notifications') return query(ref, where('recipientId', '==', user.uid));
        return query(ref, where(name === 'projects' ? 'ownerId' : 'projectOwnerId', '==', user.uid));
      }

      return ref;
    };

    const queryDescriptionFor = (name) => {
      if (permissions.admin && currentView === 'seller' && selectedSeller) {
        if (name === 'projects') return `where(ownerId == ${selectedSeller.id})`;
        if (name === 'leads' || name === 'visits' || name === 'cashbacks') return `where(projectOwnerId == ${selectedSeller.id})`;
        return 'unfiltered';
      }
      if (permissions.admin && currentView === 'admin') {
        if (name === 'notifications') return `where(recipientId in [${user.uid}, admins]), limit(500)`;
        return name === 'leads' ? 'unfiltered' : 'limit(500)';
      }
      if (currentView === 'finance') return name === 'notifications' ? `where(recipientId == ${user.uid})` : `where(createdBy == ${user.uid})`;
      if (currentView === 'buyer') {
        if (name === 'projects') return `where(status == ${PROPERTY_STATUS.ACTIVE})`;
        if (name === 'notifications') return `where(recipientId == ${user.uid})`;
        return `where(createdBy == ${user.uid})`;
      }
      if (currentView === 'seller') {
        if (name === 'notifications') return `where(recipientId == ${user.uid})`;
        return `where(${name === 'projects' ? 'ownerId' : 'projectOwnerId'} == ${user.uid})`;
      }
      return 'unfiltered';
    };

    const unsubscribers = [];
    let disposed = false;
    const startListener = (name) => {
      if (disposed) return;
      const path = name;
      const filters = queryDescriptionFor(name);
      if (import.meta.env.DEV) {
        console.info('[Zinoo Firestore] listener starting', { projectId: firebaseProjectId, path, filters, uid: user.uid });
      }
      let source;
      try {
        source = sourceFor(name);
      } catch (queryError) {
        console.error('[Zinoo Firestore] query construction failed', { path, filters, code: queryError?.code, message: queryError?.message, error: queryError });
        throw queryError;
      }
      const unsubscribe = onSnapshot(source, (snapshot) => {
        if (disposed) return;
        const lastSnapshotTime = new Date().toISOString();
        if (import.meta.env.DEV) {
          console.info('[Zinoo Firestore] snapshot received', { path, filters, documentCount: snapshot.size, lastSnapshotTime, fromCache: snapshot.metadata.fromCache });
        }
        const records = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        if (import.meta.env.DEV && name === 'projects') {
          console.info('[Zinoo Documents] Buyer property fetch', {
            firestoreCollection: 'projects',
            propertiesReturned: records.length,
            documentsReturned: records.reduce((count, project) => count + (Array.isArray(project.documents) ? project.documents.length : 0), 0),
            properties: records.map((project) => ({
              propertyId: project.id,
              firestoreDocument: `projects/${project.id}`,
              documentsFound: Array.isArray(project.documents) ? project.documents.length : 0
            }))
          });
        }
        setData((current) => ({ ...current, [name]: records }));
        setCollectionReady((current) => ({ ...current, [name]: true }));
        if (name === 'projects') setProjectDataError('');
        if (name !== 'projects' || currentView === 'buyer') {
          writeStartupCache(name === 'projects' ? 'projects' : `${user.uid}:${name}`, records);
        }
      }, (firestoreError) => {
        const detail = { code: firestoreError?.code || 'unknown', message: firestoreError?.message || String(firestoreError) };
        console.error('[Zinoo Firestore] listener failed', { projectId: firebaseProjectId, path, filters, uid: user.uid, ...detail, error: firestoreError });
        if (name === 'projects') {
          setCollectionReady((current) => ({ ...current, projects: true }));
          setProjectDataError(navigator.onLine
            ? 'We couldn’t load the latest properties. Check your connection and try again.'
            : 'You appear to be offline. Reconnect and try loading properties again.');
        } else if (navigator.onLine) {
          setError(`Firestore ${path} sync failed [${detail.code}]: ${detail.message}`);
        }
      });
      unsubscribers.push(unsubscribe);
    };

    if (currentView === 'finance') {
      startListener('notifications');
      return () => {
        disposed = true;
        unsubscribers.forEach((unsubscribe) => unsubscribe());
      };
    }

    startListener('projects');
    const cancelDeferredListeners = scheduleIdleWork(() => {
      collections.filter((name) => name !== 'projects').forEach(startListener);
    }, 1200);

    return () => {
      disposed = true;
      cancelDeferredListeners();
      unsubscribers.forEach((unsubscribe) => unsubscribe());
    };
  }, [authReady, user, permissions, currentView, selectedSeller, projectDataRetryNonce]);

  const createRecord = async (name, record) => {
    try {
      const normalizedRecord = typeof record?.lastCalculatedAt === 'string'
        ? { ...record, lastCalculatedAt: Timestamp.fromDate(new Date(record.lastCalculatedAt)) }
        : record;
      return await addDoc(collection(db, name), { ...normalizedRecord, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    } catch (saveError) {
      setError('We could not save that change. Please try again.');
      throw saveError;
    }
  };

  const updateRecord = async (name, id, changes) => {
    try {
      const normalizedChanges = typeof changes?.lastCalculatedAt === 'string'
        ? { ...changes, lastCalculatedAt: Timestamp.fromDate(new Date(changes.lastCalculatedAt)) }
        : changes;
      await updateDoc(doc(db, name, id), { ...normalizedChanges, updatedAt: serverTimestamp() });
    } catch (saveError) {
      console.error('[Zinoo Firestore] Update failed', {
        collection: name,
        documentId: id,
        code: saveError?.code,
        message: saveError?.message
      });
      setError('We could not save that change. Please try again.');
      throw saveError;
    }
  };

  const addLead = (lead) => createRecord('leads', lead);
  const updateLead = (lead) => updateRecord('leads', lead.id, lead);
  const addVisit = (visit) => createRecord('visits', visit);
  const addCashback = async (cashback) => {
    const result = await httpsCallable(functions, 'submitCashbackRequest')(cashback);
    return result.data;
  };
  const addProject = async (project) => {
    const adminCreatingForSeller = Boolean(permissions?.admin && currentView === 'seller');
    let authoritativeSeller = selectedSeller;
    if (adminCreatingForSeller) {
      if (!selectedSeller?.id) {
        const ownershipError = new Error('Choose an approved Seller before creating this project.');
        setError(ownershipError.message);
        throw ownershipError;
      }
      const sellerSnapshot = await getDoc(doc(db, 'users', selectedSeller.id));
      authoritativeSeller = sellerSnapshot.exists() ? { id: sellerSnapshot.id, ...sellerSnapshot.data() } : null;
      if (!isApprovedSellerAccount(authoritativeSeller)) {
        const ownershipError = new Error('This Seller is no longer approved to own new projects.');
        setError(ownershipError.message);
        throw ownershipError;
      }
    }
    if (adminCreatingForSeller) {
      const result = await httpsCallable(functions, 'createProjectForSeller')({
        sellerUid: authoritativeSeller.id,
        projectData: project
      });
      return result.data;
    }

    const ownerId = user.uid;
    return createRecord('projects', {
      ...project,
      ownerId,
      sellerUid: ownerId,
      status: 'pending',
      createdBy: user.uid,
      createdByRole: 'seller',
      createdByAdmin: false,
      createdOnBehalfOfSeller: false,
      approvalStatus: 'pending',
      reviewStatus: 'pending',
      isApproved: false,
      isPublished: false,
      reviewedBy: null,
      reviewedAt: null,
      approvedAt: null,
      publishedAt: null
    });
  };
  const addFlatListing = async ({ values, listingId, ownerId }) => {
    const adminCreatingForSeller = Boolean(permissions?.admin && currentView === 'seller');
    let authorizedOwnerId = user.uid;
    if (adminCreatingForSeller) {
      if (!selectedSeller?.id || ownerId !== selectedSeller.id) {
        throw new Error('Choose the approved seller account that will own this flat listing.');
      }
      authorizedOwnerId = selectedSeller.id;
    } else if (ownerId !== user.uid) {
      throw new Error('You can only create a flat listing for your own account.');
    }
    return createFlatListing({ values, listingId, ownerId: authorizedOwnerId, actorId: user.uid, isAdmin: Boolean(permissions?.admin) });
  };
  const updateProject = (project) => updateRecord('projects', project.id, project);
  const updateCashbackStatus = async (id, status) => {
    await updateRecord('cashbacks', id, { status });
    if (status === 'Approved') {
      const claim = data.cashbacks.find((item) => item.id === id);
      const lead = claim && data.leads.find((item) => item.phone === claim.buyerPhone);
      if (lead) await updateLead({ ...lead, stage: 'Purchased' });
    }
  };

  const handleAdminSwitchToBuyer = useCallback(() => {
    handleViewChange('buyer');
  }, [handleViewChange]);

  const handleAdminSwitchToSeller = useCallback(() => {
    handleViewChange('seller');
  }, [handleViewChange]);

  const handleAdminSwitchToAdmin = useCallback(() => {
    handleViewChange('admin');
  }, [handleViewChange]);

  const handleAdminSelectSeller = useCallback((seller, initialSellerTab = 'listings') => {
    if (!isApprovedSellerAccount(seller)) {
      setError('Only approved Seller accounts can own Admin-created projects.');
      return;
    }
    const context = { sellerUid: seller.uid || seller.id, sellerName: seller.displayName || seller.name || '', businessName: seller.businessName || '', enteredByAdminUid: user.uid, initialSellerTab };
    window.sessionStorage.setItem(MANAGED_SELLER_CONTEXT_KEY, JSON.stringify(context));
    startTransition(() => {
      setSelectedSeller({ ...seller, uid: seller.uid || seller.id, initialSellerTab, managedSellerContext: context });
      setCurrentView('seller');
    });
  }, [user]);

  const handleBackToAdmin = useCallback(() => {
    handleViewChange('admin');
  }, [handleViewChange]);

  const handleCustomerSupport = useCallback(() => {
    window.sessionStorage.setItem('flinokBuyerDestination', 'support');
    handleViewChange('buyer');
  }, [handleViewChange]);

  const handleSelectedSellerChange = useCallback((changes) => {
    if (selectedSeller) setSelectedSeller((current) => (current ? { ...current, ...changes } : current));
    else setProfileData((current) => (current ? { ...current, ...changes } : current));
  }, [selectedSeller]);

  if (launchSplashVisible) return <LaunchSplash />;
  if (!authReady) return <StartupLoading />;

  // The buyer experience is public. Keep it rendering while a signed-in account's
  // private profile or Firebase session is loading, so map tiles do not wait
  // for either request.
  const profilePending = Boolean(user) && profileStatus !== 'ready' && profileStatus !== 'error';
  if (!user) {
    const requireAuthentication = (intent = null) => {
      if (user) return;
      if (intent) window.sessionStorage.setItem('zinooPendingAuthenticatedAction', JSON.stringify(intent));
      // LoginScreen is lazy-loaded, so opening it from a click must be a
      // transition while its chunk is fetched.
      startTransition(() => setShowLogin(true));
    };
    return (
      <main className="live-app view-buyer buyer-experience">
          {!isOnline && <div className="offline-indicator">Offline</div>}
          {error && <div className="app-error" role="alert">{error}</div>}
          <section className="live-app-content">
            <Suspense fallback={<StartupLoading />}>
            <BuyerErrorBoundary>
              <UpdateReady>
                <BuyerApp
                  projects={publicProjects}
                  offices={publicOfficeLocations}
                  leads={[]}
                  visits={[]}
                  cashbacks={[]}
                  notifications={[]}
                  user={null}
                  buyerProfile={null}
                  permissions={null}
                  currentView="buyer"
                  isDarkMode={isDarkMode}
                  onThemeToggle={toggleTheme}
                  projectsLoading={!publicProjectsReady && publicProjects.length === 0}
                  projectsError={publicProjectsError}
                  onRetryProjects={retryPublicProjects}
                  onRequireAuth={requireAuthentication}
                  routeProject={routeProject}
                  routeStatus={routeProjectStatus}
                  routeSlug={routeSlug}
                  onProjectRouteChange={navigateProjectRoute}
                  routePathname={routePathname}
                  routeFlatId={routeFlatId}
                  onFlatRouteChange={navigateFlatRoute}
                />
              </UpdateReady>
            </BuyerErrorBoundary>
            </Suspense>
          </section>
        {showLogin && <div className="auth-modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target !== event.currentTarget || user) return;
          window.sessionStorage.removeItem('zinooPendingAuthenticatedAction');
          setPendingLead(null);
          setShowLogin(false);
        }}>
          <Suspense fallback={<StartupLoading />}>
            <LoginScreen
              presentation="modal"
              onBackToLanding={!user ? () => {
                window.sessionStorage.removeItem('zinooPendingAuthenticatedAction');
                setPendingLead(null);
                setShowLogin(false);
              } : undefined}
              initialStep={pendingLead ? 'phone' : 'home'}
              initialPhone={pendingLead?.phone || ''}
            />
          </Suspense>
        </div>}
        <div id="recaptcha-container" />
      </main>
    );
  }
  if (profilePending) return <StartupLoading />;
  if (profileStatus === 'error') {
    return (
      <main className="login-screen">
        <UpdateReady />
        <section className="login-auth-panel" role="alert">
          <h1>Profile unavailable</h1>
          <p>{error || 'Your Firebase session is active, but your Zinoo profile is unavailable.'}</p>
          <button type="button" className="login-submit" onClick={() => setProfileRetryNonce((value) => value + 1)}>
            Retry profile
          </button>
          <button type="button" className="login-inline-action" onClick={() => logoutUser().catch((signOutError) => {
            console.error('Logout error:', signOutError);
            setError('Unable to sign out. Please try again.');
          })}>
            Sign out
          </button>
        </section>
      </main>
    );
  }
  if (profileStatus !== 'ready' || !profileData || !permissions) return <StartupLoading />;

  const profileName = user.displayName || user.phoneNumber || user.email || 'User';
  const authenticatedProfile = {
    ...profileData,
    uid: user.uid,
    email: profileData?.email || user.email || '',
    phoneNumber: profileData?.phoneNumber || profileData?.phone || user.phoneNumber || '',
    displayName: profileData?.displayName || profileData?.name || user.displayName || profileName,
    photoURL: profileData?.photoURL
      || profileData?.profilePhotoURL
      || profileData?.profileImageUrl
      || profileData?.profileImageURL
      || profileData?.profilePicture
      || profileData?.avatarUrl
      || profileData?.avatarURL
      || user.photoURL
      || ''
  };

  const content = currentView === 'admin'
    ? (
      <AdminPanel
        cashbacks={data.cashbacks}
        leads={data.leads}
        notifications={data.notifications}
        projects={data.projects}
        updateProject={updateProject}
        user={authenticatedProfile}
        canDeleteProperties={Boolean(permissions?.admin)}
        isDarkMode={isDarkMode}
        onThemeToggle={toggleTheme}
        onSwitchToAdmin={handleAdminSwitchToAdmin}
        onSwitchToBuyer={handleAdminSwitchToBuyer}
        onSwitchToSeller={handleAdminSwitchToSeller}
        onSelectSeller={handleAdminSelectSeller}
        permissions={permissions}
        currentView={currentView}
        onViewChange={handleViewChange}
        onCustomerSupport={handleCustomerSupport}
        onBackToAdmin={handleBackToAdmin}
        onPageMetaChange={setAdminPageMeta}
      />
    )
    : currentView === 'seller'
      ? (
        permissions?.admin && !selectedSeller
          ? (
            <AdminPanel
              cashbacks={data.cashbacks}
              leads={data.leads}
              notifications={data.notifications}
              projects={data.projects}
              updateProject={updateProject}
              user={authenticatedProfile}
              canDeleteProperties={Boolean(permissions?.admin)}
              initialTab="seller_selection"
              isDarkMode={isDarkMode}
              onThemeToggle={toggleTheme}
              onSwitchToAdmin={handleAdminSwitchToAdmin}
              onSwitchToBuyer={handleAdminSwitchToBuyer}
              onSwitchToSeller={handleAdminSwitchToSeller}
              onSelectSeller={handleAdminSelectSeller}
              permissions={permissions}
              currentView={currentView}
              onViewChange={handleViewChange}
              onCustomerSupport={handleCustomerSupport}
              onBackToAdmin={handleBackToAdmin}
              onPageMetaChange={setAdminPageMeta}
            />
          )
          : (
            <SellerDashboard
              {...data}
              key={`seller-${selectedSeller?.id || user.uid}`}
              cashbacks={scopedCashbacks(data.cashbacks, 'seller', selectedSeller?.id || user.uid)}
              user={authenticatedProfile}
              updateProject={updateProject}
              addProject={addProject}
              addFlatListing={addFlatListing}
              isAdminView={Boolean(permissions?.admin && selectedSeller)}
              selectedSeller={selectedSeller}
              onBackToAdmin={handleBackToAdmin}
              onSelectedSellerChange={handleSelectedSellerChange}
              onCustomerSupport={handleCustomerSupport}
              isDarkMode={isDarkMode}
              onThemeToggle={toggleTheme}
              permissions={permissions}
              currentView={currentView}
              onViewChange={handleViewChange}
              onAccountDeleted={handleAccountDeleted}
            />
          )
      )
      : currentView === 'finance'
        ? <FinanceWorkspace user={authenticatedProfile} permissions={permissions} onViewChange={handleViewChange} isDarkMode={isDarkMode} onThemeToggle={toggleTheme} />
        : (
        <BuyerErrorBoundary>
          <BuyerApp
            {...data}
            offices={publicOfficeLocations}
            cashbacks={scopedCashbacks(data.cashbacks, 'buyer', user.uid)}
            user={authenticatedProfile}
            buyerProfile={profileData}
            addLead={addLead}
            updateLead={updateLead}
            addVisit={addVisit}
            addCashback={addCashback}
            isAdmin={Boolean(permissions?.admin)}
            onThemeToggle={toggleTheme}
            isDarkMode={isDarkMode}
            permissions={permissions}
            currentView={currentView}
            onViewChange={handleViewChange}
            onBackToAdmin={handleBackToAdmin}
            selectedSeller={selectedSeller}
            projectsLoading={!collectionReady.projects && data.projects.length === 0}
            projectsError={projectDataError}
            onRetryProjects={retryProjectData}
            onAccountDeleted={handleAccountDeleted}
            routeProject={routeProject}
            routeStatus={routeProjectStatus}
            routeSlug={routeSlug}
            onProjectRouteChange={navigateProjectRoute}
            routePathname={routePathname}
            routeFlatId={routeFlatId}
            onFlatRouteChange={navigateFlatRoute}
          />
        </BuyerErrorBoundary>
      );

  const headerViewLabel = permissions?.admin && currentView === 'seller' && selectedSeller
    ? `${selectedSeller.displayName || selectedSeller.name || selectedSeller.businessName || 'seller'}`
    : currentView;

  return (
    <main className={`live-app view-${currentView} ${currentView === 'buyer' ? 'buyer-experience' : 'backoffice-experience'} ${permissions?.admin && currentView === 'seller' && selectedSeller ? 'managed-seller-view' : ''}`}>
      {!isOnline && <div className="offline-indicator">Offline</div>}
      {deletionNotice && (
        <div className="account-deletion-toast modal-success" role="status" aria-live="polite">
          <span>{deletionNotice}</span>
          <button type="button" className="close-toast-btn" onClick={() => setDeletionNotice('')} aria-label="Close message">✕</button>
        </div>
      )}
      {currentView !== 'buyer' && currentView !== 'seller' && <Suspense fallback={null}><NotificationCenter notifications={data.notifications} userId={user.uid} isAdmin={Boolean(permissions?.admin)} /></Suspense>}
      {currentView !== 'buyer' && currentView !== 'seller' && (
        <header className="live-app-header">
          <div className="brand-lockup"><img src="/brand/zinoo-logo.png" alt="Zinoo"/><span>{headerViewLabel}</span></div>
          {currentView === 'admin' && <div className="admin-global-page-heading"><strong>{adminPageMeta.title}</strong><span>{adminPageMeta.description}</span></div>}
          <Suspense fallback={<div className="startup-profile-skeleton" aria-hidden="true" />}><ProfileDropdown
            user={authenticatedProfile}
            onThemeToggle={toggleTheme}
            isDarkMode={isDarkMode}
            permissions={permissions}
            currentView={currentView}
            onViewChange={handleViewChange}
            onCustomerSupport={handleCustomerSupport}
            onBackToAdmin={handleBackToAdmin}
            selectedSeller={selectedSeller}
            onAccountDeleted={handleAccountDeleted}
          /></Suspense>
        </header>
      )}
      {error && <div className="app-error" role="alert">{error}</div>}
      <section className="live-app-content">
        <Suspense fallback={<StartupLoading />}>
          <UpdateReady>{content}</UpdateReady>
        </Suspense>
      </section>
      <NativeUpdateNotice />
      {currentView === 'admin' && <ElapsedCounter />}
    </main>
  );
}

export default App;
