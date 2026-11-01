import { Heart, Home, Map as MapIcon } from 'lucide-react';

function AiConsultantIcon() {
  return (
    <svg viewBox="0 0 28 28" width="28" height="28" fill="none" aria-hidden="true" focusable="false">
      <path d="M4 12.1 14 4l10 8.1v10.1a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 22.2V12.1Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M9 14.1a5 5 0 0 1 10 0v3.2a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2v-3.2Z" fill="white" stroke="currentColor" strokeWidth="1.6" />
      <path d="M14 10.8v-1.7m-1.9 6.2v.1m3.8-.1v.1m-3.2 2.2h2.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="14" cy="8.6" r=".8" fill="#16B8D4" />
    </svg>
  );
}

export default function BuyerMobileNavigation({ activeScreen, onNavigate }) {
  return (
    <nav className="buyer-mobile-nav m3-bottom-navigation has-saved-destination has-ai-destination" aria-label="Primary navigation">
      <button type="button" className={`buyer-mobile-nav-btn ${activeScreen === 'home' ? 'active' : ''}`} aria-current={activeScreen === 'home' ? 'page' : undefined} onClick={() => onNavigate('home')}>
        <Home size={24} />
        <span>Home</span>
      </button>
      <button type="button" className={`buyer-mobile-nav-btn buyer-mobile-nav-primary ${activeScreen === 'map' ? 'active' : ''}`} aria-current={activeScreen === 'map' ? 'page' : undefined} onClick={() => onNavigate('map')}>
        <MapIcon size={24} />
        <span>Map</span>
      </button>
      <button type="button" className={`buyer-mobile-nav-btn ${activeScreen === 'saved' ? 'active' : ''}`} aria-current={activeScreen === 'saved' ? 'page' : undefined} onClick={() => onNavigate('saved')}>
        <Heart size={24} />
        <span>Saved</span>
      </button>
      <button type="button" className={`buyer-mobile-nav-btn buyer-mobile-nav-ai ${activeScreen === 'ai' ? 'active' : ''}`} aria-current={activeScreen === 'ai' ? 'page' : undefined} onClick={() => onNavigate('ai')}>
        <AiConsultantIcon />
        <span>AI Consultant</span>
      </button>
    </nav>
  );
}
