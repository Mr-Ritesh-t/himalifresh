import { NextRequest, NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

// Fast pattern to instantly drop malicious scanner probes with 0 CPU overhead
const SCANNER_PROBE_REGEX =
  /(^\/\.(?!well-known)|^\/(?:laravel|wp|backend|instance|\.aws|\.git)\/|^\/(?:wp-login\.php|xmlrpc\.php|lander|news_sitemap\.xml)$|\.env|\.yml$|\.yaml$|\.bak$|\.properties$|\.sql$|\/actuator|\/docker-compose|\/terraform|\/credentials\.json|\/serviceAccountKey\.json|\/secrets\.json|\/awsconfiguration\.json|\/amplifyconfiguration\.json|\/appsettings\.json|XOR\(|sleep\(|sysdate\()/i;

// Legacy platform URLs still indexed in Google -> 301 to canonical routes
const LEGACY_REDIRECTS: Record<string, string> = {
  '/shop/rice&flours': '/shop/rice-grains-flours',
  '/shop/dehyderateditems': '/shop/himalayan-traditional-products',
  '/shop/tea+leaves': '/shop/beverages-squashes',
  '/shop/tea leaves': '/shop/beverages-squashes',
  '/product/21308302/sel-roti-6-pcs-': '/product/sel-roti-6-pcs',
  '/product/20462828/titoura--1-pkt-': '/product/titoura',
  '/product/27725838/atta-thukpa-300-gms-': '/product/atta-thukpa',
  '/product/20463050/khukuri-different-sizes-': '/product/khukuri-different-sizes',
  '/product/27789188/prawn-crackers': '/product/prawn-crackers',
  '/product/20112139/sisnu-1-bundle-': '/product/sisnu-stinging-nettle',
  '/product/20462436/raya-ko-saag--1-bundle-': '/product/raya-ko-saag',
  '/product/19673401/gundruk--100-gms-': '/product/gundruk-100-g',
  '/product/28868422/pathe-dalo': '/product/pathe-dalo',
  '/product/20462202/kalo-nunia-500-gms-': '/product/kalo-nunia-rice',
  '/product/koka-veg-noodles': '/product/koka-veg-noodles-koka-chicken',
};

const NOINDEX_ROUTES = [
  '/account',
  '/cart',
  '/checkout',
  '/order-success',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
];

function getJwtSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret && process.env.NODE_ENV === 'production') {
    throw new Error('FATAL: JWT_SECRET environment variable must be set in production.');
  }
  return new TextEncoder().encode(
    secret || 'himali_fresh_local_dev_only_secret_key'
  );
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // 1. Instantly reject automated vulnerability scanners without loading Next.js SSR
  if (SCANNER_PROBE_REGEX.test(pathname)) {
    return new Response(null, { status: 404 });
  }

  // 1b. Serve Chrome Privacy Preserving Prefetch traffic-advice cleanly with 0 DB overhead
  if (pathname === '/.well-known/traffic-advice') {
    return new Response('[{"user_agent":"prefetch-proxy","fraction":1.0}]', {
      status: 200,
      headers: {
        'Content-Type': 'application/trafficadvice+json',
        'Cache-Control': 'public, max-age=86400',
      },
    });
  }

  // 2. Canonicalize www & http -> apex https://himalifresh.com and 301-redirect legacy indexed URLs in one hop
  const host = (request.headers.get('host') || request.nextUrl.host || '').toLowerCase().split(':')[0];
  const proto = (request.headers.get('x-forwarded-proto') || request.nextUrl.protocol.replace(':', '')).toLowerCase();
  const isWwwHost = host === 'www.himalifresh.com';
  const isHttpApex = host === 'himalifresh.com' && proto === 'http';
  const legacyTarget = LEGACY_REDIRECTS[pathname.toLowerCase()];

  if (((isWwwHost || isHttpApex) && !pathname.startsWith('/.well-known/')) || legacyTarget) {
    const targetOrigin =
      isWwwHost || host === 'himalifresh.com' ? 'https://himalifresh.com' : request.nextUrl.origin;
    const targetPath = legacyTarget || pathname;
    const targetSearch = legacyTarget ? '' : search;
    return NextResponse.redirect(`${targetOrigin}${targetPath}${targetSearch}`, 301);
  }

  // 2. Protect admin UI routes (except public admin auth pages like /admin/login, /admin/forgot-password)
  const isPublicAdminUi =
    pathname === '/admin/login' ||
    pathname.startsWith('/admin/forgot-password') ||
    pathname.startsWith('/admin/reset-password');

  if (pathname.startsWith('/admin') && !isPublicAdminUi) {
    const token = request.cookies.get('himali_admin_token')?.value;

    if (!token) {
      const loginUrl = new URL('/admin/login', request.url);
      return NextResponse.redirect(loginUrl);
    }

    try {
      const { payload } = await jwtVerify(token, getJwtSecret());
      if (payload.isUser === true || (payload.role !== 'ADMIN' && payload.role !== 'SUPER_ADMIN')) {
        throw new Error('Forbidden');
      }
      return NextResponse.next();
    } catch (err) {
      const loginUrl = new URL('/admin/login', request.url);
      const response = NextResponse.redirect(loginUrl);
      response.cookies.delete('himali_admin_token');
      return response;
    }
  }

  // 3. Protect admin API routes (except public admin auth endpoints)
  const isPublicAdminApi =
    pathname === '/api/admin/auth/login' ||
    pathname.startsWith('/api/admin/auth/otp');

  if (pathname.startsWith('/api/admin') && !isPublicAdminApi) {
    const token = request.cookies.get('himali_admin_token')?.value;
    if (!token) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    try {
      const { payload } = await jwtVerify(token, getJwtSecret());
      if (payload.isUser === true || (payload.role !== 'ADMIN' && payload.role !== 'SUPER_ADMIN')) {
        return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
      }
      return NextResponse.next();
    } catch (err) {
      return NextResponse.json({ success: false, error: 'Unauthorized or expired session' }, { status: 401 });
    }
  }

  const response = NextResponse.next();
  if (NOINDEX_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`))) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }
  return response;
}

export const config = {
  matcher: [
    /*
     * Match all requests except static chunks, images, and public assets
     */
    '/((?!_next/static|_next/image|images|favicon.ico).*)',
  ],
};
