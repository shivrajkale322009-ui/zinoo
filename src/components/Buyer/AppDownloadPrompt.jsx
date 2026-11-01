import { useEffect, useRef, useState } from 'react';

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.druvio.app&pcampaignid=web_share';
const DISMISSED_AT_KEY = 'zinooAppPromptDismissedAt';
const PLAY_STORE_CLICKED_KEY = 'zinooAppPromptPlayStoreClicked';
const REMIND_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const SHOW_AFTER_MS = 30 * 1000;

const isEligibleDevice = () => {
  if (typeof window === 'undefined') return false;
  const isAndroid = /Android/i.test(window.navigator.userAgent || '');
  const isMobileWidth = window.matchMedia('(max-width: 768px)').matches;
  const isNativeApp = Boolean(window.Capacitor?.isNativePlatform?.());
  return isAndroid && isMobileWidth && !isNativeApp;
};

export default function AppDownloadPrompt() {
  const [visible, setVisible] = useState(false);
  const dragRef = useRef(null);

  useEffect(() => {
    if (!isEligibleDevice()) return undefined;

    try {
      if (window.localStorage.getItem(PLAY_STORE_CLICKED_KEY) === 'true') return undefined;
      const dismissedAt = Number(window.localStorage.getItem(DISMISSED_AT_KEY) || 0);
      if (dismissedAt && Date.now() - dismissedAt < REMIND_AFTER_MS) return undefined;
    } catch {
      // Continue without persistence when browser storage is unavailable.
    }

    const timer = window.setTimeout(() => setVisible(true), SHOW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const dismiss = () => {
    try {
      window.localStorage.setItem(DISMISSED_AT_KEY, String(Date.now()));
    } catch {
      // The prompt still closes for this page view if storage is unavailable.
    }
    setVisible(false);
  };

  const openPlayStore = () => {
    try {
      window.localStorage.setItem(PLAY_STORE_CLICKED_KEY, 'true');
    } catch {
      // The Play Store link remains usable when storage is unavailable.
    }
  };

  const startHandleDrag = (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      lastY: event.clientY,
      lastTime: event.timeStamp
    };
    event.currentTarget.closest('.app-download-prompt')?.classList.add('is-dragging');
  };

  const moveHandleDrag = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const distance = Math.max(0, event.clientY - drag.startY);
    const prompt = event.currentTarget.closest('.app-download-prompt');
    prompt?.style.setProperty('--app-download-prompt-drag-y', `${distance}px`);
    drag.lastY = event.clientY;
    drag.lastTime = event.timeStamp;
  };

  const finishHandleDrag = (event) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);

    const prompt = event.currentTarget.closest('.app-download-prompt');
    const distance = Math.max(0, event.clientY - drag.startY);
    const elapsed = Math.max(1, event.timeStamp - drag.lastTime);
    const velocity = (event.clientY - drag.lastY) / elapsed;
    if (event.type !== 'pointercancel' && (distance > 96 || (distance > 32 && velocity > 0.65))) {
      prompt?.classList.remove('is-dragging');
      prompt?.classList.add('is-dismissing');
      window.setTimeout(dismiss, 180);
      return;
    }

    prompt?.classList.remove('is-dragging');
    prompt?.style.setProperty('--app-download-prompt-drag-y', '0px');
  };

  if (!visible) return null;

  return (
    <aside className="app-download-prompt" aria-label="Download the Zinoo app">
      <div
        className="app-download-prompt-drag-handle"
        aria-hidden="true"
        onPointerDown={startHandleDrag}
        onPointerMove={moveHandleDrag}
        onPointerUp={finishHandleDrag}
        onPointerCancel={finishHandleDrag}
      >
        <span />
      </div>
      <img className="app-download-prompt-icon" src="/zinoo-app-icon.png" alt="Zinoo" />
      <h2>A better Zinoo experience</h2>
      <p>Browse projects faster with the Zinoo app.</p>
      <a className="app-download-prompt-store-link" href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer" onClick={openPlayStore}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#34A853" d="M2.4 1.8 14.1 12 2.4 22.2c-.3-.4-.4-.9-.4-1.5V3.3c0-.6.1-1.1.4-1.5Z"/><path fill="#4285F4" d="m2.4 1.8 14 7.7-2.3 2.5L2.4 1.8Z"/><path fill="#FBBC04" d="m14.1 12 2.3 2.5-14 7.7L14.1 12Z"/><path fill="#EA4335" d="m14.1 12 2.3-2.5 4.2 2.3c1 .5 1 1.9 0 2.4l-4.2 2.3-2.3-2.5Z"/></svg>
        <span>Get it on Google Play</span>
      </a>
      <button type="button" className="app-download-prompt-later" onClick={dismiss}>Maybe later</button>
    </aside>
  );
}
