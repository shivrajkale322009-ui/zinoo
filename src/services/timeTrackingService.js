import { analytics, db } from '../firebaseConfig';
import { logEvent } from 'firebase/analytics';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';

class TimeTrackingService {
  constructor() {
    this.sessionStartTime = null;
    this.currentScreen = null;
    this.screenStartTime = null;
    this.userId = null;
    this.sessionId = null;
    this.init();
  }

  init() {
    if (typeof window !== 'undefined') {
      this.sessionStartTime = Date.now();
      this.sessionId = 'session_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
      this.userId = localStorage.getItem('timeTrackingUserId') || this.generateUserId();
      localStorage.setItem('timeTrackingUserId', this.userId);
      
      // Track app open to both Analytics and Firestore
      this.logEvent('app_open', {
        user_id: this.userId,
        timestamp: this.sessionStartTime
      });
      this.saveToFirestore('app_open', {
        screenName: 'app_launch',
        durationMs: 0
      });

      // Track page visibility changes
      document.addEventListener('visibilitychange', () => this.handleVisibilityChange());
      
      // Track session end on page unload
      window.addEventListener('beforeunload', () => this.endSession());
    }
  }

  generateUserId() {
    return 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
  }

  setUserId(userId) {
    this.userId = userId;
    localStorage.setItem('timeTrackingUserId', userId);
  }

  handleVisibilityChange() {
    if (document.hidden) {
      // App hidden, track screen time
      if (this.currentScreen && this.screenStartTime) {
        const duration = Date.now() - this.screenStartTime;
        this.logEvent('screen_view_end', {
          screen_name: this.currentScreen,
          duration_ms: duration,
          user_id: this.userId
        });
        this.saveToFirestore('screen_view', {
          screenName: this.currentScreen,
          durationMs: duration
        });
      }
    } else {
      // App visible, resume tracking
      if (this.currentScreen) {
        this.screenStartTime = Date.now();
        this.logEvent('screen_view_start', {
          screen_name: this.currentScreen,
          user_id: this.userId
        });
      }
    }
  }

  trackScreen(screenName) {
    if (!screenName || screenName === this.currentScreen) return;

    // End previous screen tracking
    if (this.currentScreen && this.screenStartTime) {
      const duration = Date.now() - this.screenStartTime;
      this.logEvent('screen_view_end', {
        screen_name: this.currentScreen,
        duration_ms: duration,
        user_id: this.userId
      });
      this.saveToFirestore('screen_view', {
        screenName: this.currentScreen,
        durationMs: duration
      });
    }

    // Start new screen tracking
    this.currentScreen = screenName;
    this.screenStartTime = Date.now();
    this.logEvent('screen_view', {
      screen_name: screenName,
      user_id: this.userId
    });
  }

  trackEvent(eventName, params = {}) {
    this.logEvent(eventName, {
      ...params,
      user_id: this.userId,
      timestamp: Date.now()
    });
  }

  trackFeatureUsage(featureName, durationMs = null) {
    this.logEvent('feature_usage', {
      feature_name: featureName,
      duration_ms: durationMs,
      user_id: this.userId
    });
    this.saveToFirestore('feature_usage', {
      featureName,
      durationMs: durationMs || 0
    });
  }

  getSessionDuration() {
    if (!this.sessionStartTime) return 0;
    return Date.now() - this.sessionStartTime;
  }

  getCurrentScreenDuration() {
    if (!this.screenStartTime) return 0;
    return Date.now() - this.screenStartTime;
  }

  endSession() {
    const sessionDuration = this.getSessionDuration();
    
    // End current screen tracking
    if (this.currentScreen && this.screenStartTime) {
      const screenDuration = Date.now() - this.screenStartTime;
      this.logEvent('screen_view_end', {
        screen_name: this.currentScreen,
        duration_ms: screenDuration,
        user_id: this.userId
      });
      this.saveToFirestore('screen_view', {
        screenName: this.currentScreen,
        durationMs: screenDuration
      });
    }

    // Track session end
    this.logEvent('session_end', {
      user_id: this.userId,
      session_duration_ms: sessionDuration,
      timestamp: Date.now()
    });
    this.saveToFirestore('session_end', {
      screenName: 'app_close',
      durationMs: sessionDuration
    });

    this.sessionStartTime = null;
    this.currentScreen = null;
    this.screenStartTime = null;
  }

  async saveToFirestore(eventType, data) {
    if (!this.userId) return;
    
    try {
      await addDoc(collection(db, 'userTimeTracking'), {
        userId: this.userId,
        sessionId: this.sessionId,
        eventType,
        screenName: data.screenName || 'unknown',
        durationMs: data.durationMs || 0,
        featureName: data.featureName || null,
        timestamp: serverTimestamp(),
        platform: typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform() ? 'android' : 'web'
      });
    } catch (error) {
      console.error('Failed to save time tracking to Firestore:', error);
    }
  }

  logEvent(eventName, params) {
    if (analytics) {
      try {
        logEvent(analytics, eventName, params);
      } catch (error) {
        console.error('Analytics logging error:', error);
      }
    }
  }
}

// Singleton instance
export const timeTrackingService = new TimeTrackingService();
export default timeTrackingService;
