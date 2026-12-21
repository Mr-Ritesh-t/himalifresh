import { describe, it, expect, vi } from 'vitest';
import { formatPrice, slugify, generateOrderNumber, MINIMUM_ORDER_AMOUNT } from '@/lib/utils';
import { buildWhatsAppOrderMessage, generateWhatsAppUrl, formatWhatsAppPhone } from '@/lib/whatsapp';
import { checkoutSchema, productSchema, categorySchema, loginSchema } from '@/lib/validations';
import { hashPassword, verifyPassword, createAdminToken, verifyAdminToken } from '@/lib/auth';

describe('1. Utility Functions & Price Formatting', () => {
  it('formats INR prices correctly', () => {
    const formatted = formatPrice(320);
    expect(formatted).toContain('320');
  });

  it('slugifies titles with special characters accurately', () => {
    expect(slugify('Bamboo Shoot Pickle (Tama)')).toBe('bamboo-shoot-pickle-tama');
    expect(slugify('Himalayan Timur (100% Organic)')).toBe('himalayan-timur-100-organic');
    expect(slugify('  Spices & Seasonings   ')).toBe('spices-seasonings');
  });

  it('generates unique order numbers with HF- prefix', () => {
    const num1 = generateOrderNumber();
    const num2 = generateOrderNumber();
    expect(num1).toMatch(/^HF-\d{8}-\d{4}$/);
    expect(num2).toMatch(/^HF-\d{8}-\d{4}$/);
    expect(num1).not.toBe(num2);
  });

  it('enforces a ₹499 minimum order amount', () => {
    expect(MINIMUM_ORDER_AMOUNT).toBe(499);
  });
});

describe('2. WhatsApp Message & Order Formatting', () => {
  it('builds a detailed WhatsApp order enquiry message', () => {
    const message = buildWhatsAppOrderMessage({
      orderNumber: 'HF-20261120-1001',
      customerName: 'Pema Bhutia',
      phone: '9832078728',
      address: 'Near Dagapur Bridge, Hill Cart Road',
      city: 'Siliguri',
      pincode: '734003',
      landmark: 'Next to Tea Stall',
      instructions: 'Deliver after 4 PM',
      totalAmount: 700,
      items: [
        {
          name: 'Bamboo Shoot Pickle',
          weight: '400 g',
          quantity: 1,
          price: 320,
          subtotal: 320,
        },
        {
          name: 'King Chilli Pickle',
          weight: '200 g',
          quantity: 1,
          price: 380,
          subtotal: 380,
        },
      ],
    });

    expect(message).toContain('HIMALI FRESH - NEW ORDER ENQUIRY');
    expect(message).toContain('#HF-20261120-1001');
    expect(message).toContain('Pema Bhutia');
    expect(message).toContain('*Bamboo Shoot Pickle* (400 g) x 1 = ₹320');
    expect(message).toContain('*King Chilli Pickle* (200 g) x 1 = ₹380');
    expect(message).toContain('₹700');
    expect(message).toContain('Next to Tea Stall');
    expect(message).toContain('Deliver after 4 PM');
  });

  it('generates a valid, properly URL-encoded WhatsApp click-to-chat URL', () => {
    const message = 'Hello Himali Fresh';
    const url = generateWhatsAppUrl('+91 98320 78728', message);
    expect(url).toBe('https://wa.me/919832078728?text=Hello%20Himali%20Fresh');
  });

  it('automatically prepends +91 country code for 10-digit and 0-prefixed Indian phone numbers', () => {
    expect(formatWhatsAppPhone('7477768499')).toBe('917477768499');
    expect(formatWhatsAppPhone('07477768499')).toBe('917477768499');
    expect(formatWhatsAppPhone('0091 74777 68499')).toBe('917477768499');
    expect(formatWhatsAppPhone('9123456789')).toBe('919123456789');
    expect(generateWhatsAppUrl('7477768499')).toBe('https://wa.me/917477768499');
  });
});

describe('3. Validation Schemas (Input Security & Anti-Tampering)', () => {
  it('validates correct customer checkout input', () => {
    const valid = {
      customerName: 'Sunita Pradhan',
      phone: '9832012345',
      address: 'House 45, Pradhan Nagar',
      city: 'Siliguri',
      pincode: '734001',
      landmark: null,
      instructions: null,
      items: [{ productId: 'prod-123', quantity: 2 }],
    };
    const result = checkoutSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it('rejects invalid PIN code format', () => {
    const invalid = {
      customerName: 'Sunita Pradhan',
      phone: '9832012345',
      address: 'House 45, Pradhan Nagar',
      city: 'Siliguri',
      pincode: '7340', // only 4 digits, must be 6
      items: [{ productId: 'prod-123', quantity: 1 }],
    };
    const result = checkoutSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('rejects zero or negative quantities', () => {
    const invalid = {
      customerName: 'Sunita Pradhan',
      phone: '9832012345',
      address: 'House 45, Pradhan Nagar',
      city: 'Siliguri',
      pincode: '734001',
      items: [{ productId: 'prod-123', quantity: 0 }],
    };
    const result = checkoutSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('rejects empty items cart', () => {
    const invalid = {
      customerName: 'Sunita Pradhan',
      phone: '9832012345',
      address: 'House 45, Pradhan Nagar',
      city: 'Siliguri',
      pincode: '734001',
      items: [],
    };
    const result = checkoutSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it('validates product schema correctly', () => {
    const valid = {
      name: 'Darjeeling Tea',
      slug: 'darjeeling-tea',
      description: 'First flush organic tea',
      price: 450,
      weight: '100 g',
      mainImageUrl: '/images/tea.jpg',
      categoryId: 'cat-1',
    };
    const result = productSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it('rejects negative or zero prices', () => {
    const invalid = {
      name: 'Free Item',
      slug: 'free-item',
      description: 'Zero cost product',
      price: -50,
      weight: '100 g',
      mainImageUrl: '/images/item.jpg',
      categoryId: 'cat-1',
    };
    const result = productSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });
});

describe('4. Authentication & Security Layer', () => {
  it('hashes passwords securely and verifies them', async () => {
    const raw = 'HimaliFresh@2026!';
    const hash = await hashPassword(raw);
    expect(hash).not.toBe(raw);
    expect(hash.startsWith('$2')).toBe(true);

    const matches = await verifyPassword(raw, hash);
    expect(matches).toBe(true);

    const badMatches = await verifyPassword('WrongPassword', hash);
    expect(badMatches).toBe(false);
  });

  it('creates and verifies cryptographically signed JWT admin session tokens', async () => {
    const user = {
      id: 'admin-uuid-1',
      email: 'admin@himalifresh.com',
      role: 'SUPER_ADMIN',
      name: 'Store Owner',
    };

    const token = await createAdminToken(user);
    expect(typeof token).toBe('string');
    expect(token.split('.').length).toBe(3);

    const verified = await verifyAdminToken(token);
    expect(verified).not.toBeNull();
    expect(verified?.id).toBe(user.id);
    expect(verified?.email).toBe(user.email);
    expect(verified?.role).toBe(user.role);
  });

  it('rejects tampered JWT tokens', async () => {
    const tampered = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.tampered.signature';
    const verified = await verifyAdminToken(tampered);
    expect(verified).toBeNull();
  });
});

describe('5. Brevo Email Integration & Checkout Email Validation', () => {
  it('accepts valid email and optional null/empty email in checkoutSchema', () => {
    const withEmail = {
      customerName: 'Sunita Pradhan',
      email: 'sunita@example.com',
      phone: '9832012345',
      address: 'House 45, Pradhan Nagar',
      city: 'Siliguri',
      pincode: '734001',
      items: [{ productId: 'prod-123', quantity: 2 }],
    };
    expect(checkoutSchema.safeParse(withEmail).success).toBe(true);

    const withEmptyEmail = { ...withEmail, email: '' };
    expect(checkoutSchema.safeParse(withEmptyEmail).success).toBe(true);

    const withoutEmail = { ...withEmail, email: undefined };
    expect(checkoutSchema.safeParse(withoutEmail).success).toBe(true);
  });

  it('rejects invalid email formats in checkoutSchema', () => {
    const invalidEmail = {
      customerName: 'Sunita Pradhan',
      email: 'not-an-email',
      phone: '9832012345',
      address: 'House 45, Pradhan Nagar',
      city: 'Siliguri',
      pincode: '734001',
      items: [{ productId: 'prod-123', quantity: 2 }],
    };
    const res = checkoutSchema.safeParse(invalidEmail);
    expect(res.success).toBe(false);
  });

  it('handles missing BREVO_API_KEY gracefully without throwing errors', async () => {
    const { sendBrevoEmail } = await import('@/lib/brevo');
    const prevKey = process.env.BREVO_API_KEY;
    delete process.env.BREVO_API_KEY;

    const res = await sendBrevoEmail({
      to: [{ email: 'test@example.com' }],
      subject: 'Test Subject',
      htmlContent: '<p>Test</p>',
    });

    expect(res.success).toBe(false);
    expect(res.skipped).toBe(true);

    if (prevKey) {
      process.env.BREVO_API_KEY = prevKey;
    }
  });
});

describe('6. Indian Postal PIN Code Verification & Deliverability', () => {
  it('validates 6-digit Indian PIN codes and flags local Himalayan express delivery', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockImplementation(async (url: any) => {
      if (typeof url === 'string' && url.includes('734003')) {
        return {
          ok: true,
          json: async () => [{
            Status: 'Success',
            PostOffice: [{ District: 'Darjeeling', State: 'West Bengal', Block: 'Siliguri' }],
          }],
        } as any;
      }
      return {
        ok: true,
        json: async () => [{
          Status: 'Success',
          PostOffice: [{ District: 'Central Delhi', State: 'Delhi', Block: 'New Delhi' }],
        }],
      } as any;
    });

    const { verifyPincode } = await import('@/lib/pincode');

    // Local Siliguri PIN
    const local = await verifyPincode('734003');
    expect(local.valid).toBe(true);
    expect(local.deliverable).toBe(true);
    expect(local.deliveryType).toContain('Himalayan Express');

    // Pan-India Metro (Delhi) PIN
    const delhi = await verifyPincode('110001');
    expect(delhi.valid).toBe(true);
    expect(delhi.deliverable).toBe(true);

    fetchSpy.mockRestore();
  });

  it('rejects invalid PIN code lengths and formats', async () => {
    const { verifyPincode } = await import('@/lib/pincode');

    const short = await verifyPincode('7340');
    expect(short.valid).toBe(false);
    expect(short.deliverable).toBe(false);

    const startsWithZero = await verifyPincode('012345');
    expect(startsWithZero.valid).toBe(false);
    expect(startsWithZero.deliverable).toBe(false);

    const alpha = await verifyPincode('73400A');
    expect(alpha.valid).toBe(false);
    expect(alpha.deliverable).toBe(false);
  });
});

describe('7. JWT Role Isolation & Auth Security', () => {
  it('prevents customer user tokens from authenticating as admin and vice versa', async () => {
    const {
      createAdminToken,
      verifyAdminToken,
      createUserToken,
      verifyUserToken,
    } = await import('@/lib/auth');

    const userToken = await createUserToken({
      id: 'user-1',
      email: 'customer@example.com',
      name: 'Customer',
      phone: '9876543210',
    });

    const adminToken = await createAdminToken({
      id: 'admin-1',
      email: 'admin@himalifresh.com',
      role: 'SUPER_ADMIN',
      name: 'Owner',
    });

    expect(await verifyUserToken(userToken)).not.toBeNull();
    expect(await verifyAdminToken(userToken)).toBeNull();

    expect(await verifyAdminToken(adminToken)).not.toBeNull();
    expect(await verifyUserToken(adminToken)).toBeNull();
  });
});

describe('8. Storage Media Pruning & Key Extraction', () => {
  it('correctly extracts Tigris keys from uploaded image paths and safeguards static assets', async () => {
    const { extractTigrisKey, deleteStoredImage } = await import('@/lib/tigris');

    // Uploaded product and category URLs
    expect(extractTigrisKey('/api/images/products/mushroom-12345.jpg')).toBe('products/mushroom-12345.jpg');
    expect(extractTigrisKey('/api/images/categories/spices-67890.png')).toBe('categories/spices-67890.png');
    expect(extractTigrisKey('https://t3.storage.dev/himalifresh-images/products/tea-pack.webp')).toBe('products/tea-pack.webp');

    // Static repository assets must return null and never be deleted
    expect(extractTigrisKey('/images/herobanner.png')).toBeNull();
    expect(extractTigrisKey('/images/logo.jpg')).toBeNull();
    expect(extractTigrisKey('')).toBeNull();

    // deleteStoredImage should safely return false without throwing on static assets
    const result = await deleteStoredImage('/images/herobanner.png');
    expect(result).toBe(false);
  });
});
