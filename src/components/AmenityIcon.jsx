import React from 'react';
import { Baby, BrickWall, Cctv, CloudRain, DoorOpen, Droplets, Footprints, Lightbulb, Route, ShieldCheck, Signpost, Sparkles, Trees, Waves, Zap } from 'lucide-react';

const AMENITY_ICONS = {
  'internal roads': Route,
  'road access': Signpost,
  electricity: Zap,
  'water supply': Droplets,
  'drainage system': Waves,
  'street lights': Lightbulb,
  'gated entrance': DoorOpen,
  security: ShieldCheck,
  cctv: Cctv,
  'compound wall': BrickWall,
  'garden park': Trees,
  'garden': Trees,
  'park': Trees,
  'children s play area': Baby,
  'childrens play area': Baby,
  'walking track': Footprints,
  'rainwater harvesting': CloudRain
};

export default function AmenityIcon({ name, size = 14, ...props }) {
  const key = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const Icon = AMENITY_ICONS[key] || Sparkles;
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true" {...props} />;
}
