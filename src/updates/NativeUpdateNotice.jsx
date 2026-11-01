import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';
import { AppUpdate } from '@capawesome/capacitor-app-update';
import { nativeUpdateState } from './nativeUpdatePolicy';
import './updates.css';

export default function NativeUpdateNotice() {
  const [state, setState] = useState('none');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android' || !import.meta.env.PROD) return;
    let active = true;
    let lastCheck = 0;
    let checking = false;
    const handles = [];
    const check = async (force = false) => {
      if (checking || (!force && Date.now() - lastCheck < 15 * 60 * 1000)) return;
      checking = true;
      lastCheck = Date.now();
      try {
        const info = await AppUpdate.getAppUpdateInfo();
        if (!active) return;
        setState(nativeUpdateState(info));
      } catch { /* Offline and sideloaded installs can have no Google Play update info. */ }
      finally { checking = false; }
    };
    const keep = (promise) => promise.then((handle) => active ? handles.push(handle) : handle.remove()).catch(() => {});
    keep(AppUpdate.addListener('onFlexibleUpdateStateChange', (event) => {
      if (!active) return;
      if (event.installStatus === 11) setState('downloaded');
      else if ([1, 2, 3].includes(event.installStatus)) setState('downloading');
      else if ([5, 6].includes(event.installStatus)) { setState('none'); void check(true); }
    }));
    keep(NativeApp.addListener('appStateChange', ({ isActive }) => { if (isActive) void check(); }));
    void check();
    return () => { active = false; handles.forEach((handle) => { void handle.remove(); }); };
  }, []);

  const update = async () => {
    setBusy(true);
    setError('');
    try {
      if (state === 'downloaded') {
        await AppUpdate.completeFlexibleUpdate();
      } else {
        const info = await AppUpdate.getAppUpdateInfo();
        const next = nativeUpdateState(info);
        if (next === 'required' && info.immediateUpdateAllowed) await AppUpdate.performImmediateUpdate();
        else if (next === 'required-store') await AppUpdate.openAppStore();
        else setState(next);
      }
    } catch { setError('Couldn’t update right now. Please try again later.'); }
    finally { setBusy(false); }
  };

  if (state === 'none' || state === 'downloading') return null;
  if (state === 'required' || state === 'required-store') return <div className="zinoo-required-update-screen">
    <aside className="zinoo-update-notice zinoo-update-notice--required" role="alertdialog" aria-modal="true" aria-labelledby="zinoo-update-title">
      <div><strong id="zinoo-update-title">Update required</strong>
        <p>{error || 'Please update Zinoo from Google Play to continue using the app.'}</p></div>
      <div className="zinoo-update-actions">
        <button type="button" disabled={busy} onClick={update}>{busy ? 'Please wait…' : state === 'required-store' ? 'Open Play Store' : 'Update now'}</button>
      </div>
    </aside>
  </div>;
  return <aside className="zinoo-update-notice" aria-label="App update">
    <div><strong>{state === 'downloaded' ? 'Your update is ready' : 'A Zinoo update is available'}</strong>
      <p>{error || (state === 'downloaded' ? 'Finish what you’re doing before restarting.' : state === 'store' ? 'Get the latest version from Google Play.' : 'You can keep browsing while it downloads.')}</p></div>
    <div className="zinoo-update-actions">
      <button type="button" disabled={busy} onClick={update}>{busy ? 'Please wait…' : state === 'downloaded' ? 'Restart to update' : state === 'store' ? 'Open Play Store' : 'Update'}</button>
    </div>
  </aside>;
}
