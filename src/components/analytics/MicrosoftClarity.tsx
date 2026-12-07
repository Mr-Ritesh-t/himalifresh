'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import Clarity from '@microsoft/clarity';

const CLARITY_PROJECT_ID = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID || 'zpi7rd0xre';
const CONSENT_STORAGE_KEY = 'himali_cookie_consent';

function applyClarityConsent(level: string | null) {
  if (typeof window === 'undefined' || typeof (window as any).clarity !== 'function') {
    return;
  }

  if (level === 'all') {
    Clarity.consentV2({
      ad_Storage: 'granted',
      analytics_Storage: 'granted',
    });
  } else if (level === 'essential') {
    Clarity.consentV2({
      ad_Storage: 'denied',
      analytics_Storage: 'denied',
    });
  }
}

export function trackClarityEvent(eventName: string) {
  if (typeof window !== 'undefined' && typeof (window as any).clarity === 'function') {
    try {
      Clarity.event(eventName);
    } catch {
      // Ignore analytics errors
    }
  }
}

export function MicrosoftClarity() {
  const pathname = usePathname();
  const initializedRef = useRef(false);

  useEffect(() => {
    if (!CLARITY_PROJECT_ID || pathname?.startsWith('/admin')) {
      return;
    }

    if (!initializedRef.current) {
      Clarity.init(CLARITY_PROJECT_ID);
      initializedRef.current = true;

      try {
        const storedConsent = localStorage.getItem(CONSENT_STORAGE_KEY);
        applyClarityConsent(storedConsent);
      } catch {
        // Ignore localStorage restrictions
      }
    }
  }, [pathname]);

  useEffect(() => {
    const handleConsentChange = (e: Event) => {
      const customEvent = e as CustomEvent<'all' | 'essential'>;
      applyClarityConsent(customEvent.detail);
    };

    window.addEventListener('himali:cookie-consent', handleConsentChange);
    return () => window.removeEventListener('himali:cookie-consent', handleConsentChange);
  }, []);

  return null;
}
