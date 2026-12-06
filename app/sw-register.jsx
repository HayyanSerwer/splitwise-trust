'use client';

import { useEffect } from 'react';

export default function ServiceWorkerRegister() {
  useEffect(() => {
    // Skip in dev so stale cached chunks don't fight hot reload.
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    // Restricted browser contexts can throw while accessing serviceWorker,
    // before register() returns a promise. Offline support must not break login.
    try {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    } catch {
      // The app still works online when service workers are unavailable.
    }
  }, []);
  return null;
}
