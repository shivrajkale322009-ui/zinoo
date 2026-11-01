import {
  Compass,
  Bot,
  Heart,
  Home,
  MapPin,
  Settings
} from 'lucide-react';

export const DEFAULT_FILTERS = {
  budgetMin: 400000,
  budgetMax: 5000000,
  transactionType: 'buy',
  landZones: [],
  zones: [],
  naStatuses: [],
  bestFor: [],
  bankLoan: false,
  installmentMax: 0,
  verified: false,
  minScore: 0
};

export const SIDEBAR_ITEMS = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'map', label: 'Map', icon: Compass },
  { id: 'saved', label: 'Saved', icon: Heart },
  { id: 'ai', label: 'Zinoo AI', icon: Bot },
  { id: 'nearby', label: 'Nearby', icon: MapPin, disabled: true },
  { id: 'settings', label: 'Settings', icon: Settings, disabled: true }
];
