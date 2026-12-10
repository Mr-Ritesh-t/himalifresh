import { notFound, permanentRedirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';

const NOISE_TOKENS = new Set(['g', 'gm', 'gms', 'kg', 'ml', 'l', 'pkt', 'pcs', 'pc', 'bundle', 'pack', 'jar', 'bottle', 'size', 'sizes', 'different']);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !NOISE_TOKENS.has(t));
}

interface LegacyProductPageProps {
  params: Promise<{ slug: string; legacy: string[] }>;
}

/**
 * Handles legacy catalog URLs in the format `/product/<numeric-id>/<Product-Title>`
 * by finding the best matching active product and issuing a permanent redirect.
 */
export default async function LegacyProductRedirectPage({ params }: LegacyProductPageProps) {
  const { slug, legacy } = await params;

  if (!/^\d+$/.test(slug) || !legacy?.length) {
    notFound();
  }

  let rawTitle = legacy.join(' ');
  try {
    rawTitle = decodeURIComponent(rawTitle);
  } catch {
    // Keep undecoded string if percent-encoding is malformed
  }
  const candidateSlug = rawTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const queryTokens = tokenize(rawTitle);

  let products: { slug: string; name: string }[] = [];
  try {
    products = await prisma.product.findMany({
      where: { isActive: true },
      select: { slug: true, name: true },
    });
  } catch {
    permanentRedirect('/shop');
  }

  // 1. Exact slug match first
  const exact = products.find((p) => p.slug === candidateSlug);
  if (exact) {
    permanentRedirect(`/product/${exact.slug}`);
  }

  // 2. Best token-overlap match
  if (queryTokens.length > 0) {
    let bestSlug: string | null = null;
    let bestScore = 0;

    for (const p of products) {
      const pTokens = new Set([...tokenize(p.slug), ...tokenize(p.name)]);
      let matches = 0;
      for (const qt of queryTokens) {
        if (pTokens.has(qt)) matches++;
      }
      if (matches > 0) {
        const score = matches / queryTokens.length;
        if (score > bestScore && (matches >= 2 || (queryTokens.length === 1 && matches === 1))) {
          bestScore = score;
          bestSlug = p.slug;
        }
      }
    }

    if (bestSlug && bestScore >= 0.5) {
      permanentRedirect(`/product/${bestSlug}`);
    }
  }

  permanentRedirect('/shop');
}
