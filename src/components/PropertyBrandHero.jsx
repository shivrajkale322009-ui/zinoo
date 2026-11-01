import React from 'react';
import { Camera, ChevronRight, MapPin, MessageCircle, ShieldCheck } from 'lucide-react';

export default function PropertyBrandHero({ name, location, property, preview = false }) {
  const openWhatsApp = (event) => {
    event.stopPropagation();
    const contact = property?.whatsappNumber || property?.salesContact || property?.siteVisitContact || property?.contactNumber;
    const digits = String(contact || '').replace(/\D/g, '');
    if (!digits) {
      event.currentTarget.setAttribute('aria-label', 'WhatsApp contact unavailable for this project');
      return;
    }
    const text = `Hi, I am interested in ${name}${location ? ` at ${location}` : ''}. I found this project on Zinoo.`;
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };
  return <div className="property-brand-hero" style={{ backgroundImage: "url('/property-hero-landscape.png')" }}>
    <div className="property-brand-hero-top"><img src="/brand/zinoo-wordmark-blue.svg" alt="Zinoo" /></div>
    <div className="property-brand-hero-copy">
      <h2 title={name}>{name || 'Project name'}</h2>
      <p><MapPin size={18} /><span>{location || 'Location available on request'}</span></p>
      <span className="property-brand-photo-status"><Camera size={14} aria-hidden="true" /> Photos coming soon</span>
    </div>
    <div className="property-brand-hero-bottom">
      <span className="property-brand-title"><span className="property-brand-trust-icon"><ShieldCheck size={24} aria-hidden="true" /></span><span><strong>Clear Title</strong><small>Project details verified by Zinoo</small></span></span>
      {preview
        ? <span className="property-brand-whatsapp"><MessageCircle size={20} /><span>WhatsApp Now</span><ChevronRight size={16} /></span>
        : <button type="button" className="property-brand-whatsapp" onClick={openWhatsApp}><MessageCircle size={20} /><span>WhatsApp Now</span><ChevronRight size={16} /></button>}
    </div>
  </div>;
}
