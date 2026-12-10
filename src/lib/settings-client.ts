export interface PublicBusinessSettings {
  businessName?: string;
  tagline?: string;
  phone?: string;
  whatsappNumber?: string;
  email?: string;
  address?: string;
  mapUrl?: string;
  logoUrl?: string;
  heroImageUrl?: string;
  announcement?: string;
  homepageHeading?: string;
  homepageDescription?: string;
  socialLinks?: string;
  aboutStory?: string;
}

const SETTINGS_TTL_MS = 60_000;
let cachedSettings: PublicBusinessSettings | null = null;
let cachedAt = 0;
let inflightPromise: Promise<PublicBusinessSettings | null> | null = null;

/**
 * Deduplicates concurrent client-side fetches to `/api/settings` (e.g. Header + Footer mounting together)
 * and caches the result briefly in memory so page transitions don't hit the database repeatedly.
 */
export function fetchSharedSettings(): Promise<PublicBusinessSettings | null> {
  const now = Date.now();
  if (cachedSettings && now - cachedAt < SETTINGS_TTL_MS) {
    return Promise.resolve(cachedSettings);
  }

  if (!inflightPromise) {
    inflightPromise = fetch('/api/settings')
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && data?.settings) {
          cachedSettings = data.settings;
          cachedAt = Date.now();
          return cachedSettings;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        inflightPromise = null;
      });
  }

  return inflightPromise;
}
