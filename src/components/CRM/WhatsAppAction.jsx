import React, { useId, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';

const WhatsAppLauncher = registerPlugin('WhatsAppLauncher');

export default function WhatsAppAction({ url, name = 'buyer' }) {
  const dialog = useRef(null);
  const titleId = useId();
  const [error, setError] = useState('');
  const android = Capacitor.getPlatform() === 'android' || /Android/i.test(navigator.userAgent);
  const open = async (business) => {
    const phone = new URL(url).pathname.replace(/\D/g, '');
    const packageName = business ? 'com.whatsapp.w4b' : 'com.whatsapp';
    if (Capacitor.isNativePlatform()) {
      try {
        await WhatsAppLauncher.open({ phone, business });
        dialog.current.close();
      } catch {
        setError(`${business ? 'WhatsApp Business' : 'WhatsApp'} could not open. Check that it is installed.`);
      }
    } else {
      window.location.href = `intent://send?phone=${phone}#Intent;scheme=whatsapp;package=${packageName};S.browser_fallback_url=${encodeURIComponent(url)};end`;
      dialog.current.close();
    }
  };
  return <>
    <a href={url} target="_blank" rel="noopener noreferrer" className="crm-icon-btn whatsapp" title={`WhatsApp ${name}`} aria-label={`WhatsApp ${name}`} onClick={(event) => {
      if (!android) return;
      event.preventDefault();
      setError('');
      dialog.current.showModal();
    }}><img src="/loan-whatsapp-icon.png" width={24} height={24} alt="" aria-hidden="true" style={{ objectFit: 'contain' }} /></a>
    <dialog ref={dialog} className="crm-note-dialog" aria-labelledby={titleId}>
      <h3 id={titleId}>Open chat with</h3>
      <div className="crm-whatsapp-choices">
        <button type="button" className="crm-btn crm-btn-primary" onClick={() => open(true)}>WhatsApp Business</button>
        <button type="button" className="crm-btn crm-btn-secondary" onClick={() => open(false)}>WhatsApp</button>
        <button type="button" className="crm-btn crm-btn-secondary" onClick={() => dialog.current.close()}>Cancel</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </dialog>
  </>;
}
