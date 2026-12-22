'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  ShoppingBag,
  Package,
  Pencil,
  ShieldCheck,
  ChevronRight,
  Minimize2,
} from 'lucide-react';

export function AdminQuickBar() {
  const pathname = usePathname();
  const [isAdmin, setIsAdmin] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [productId, setProductId] = useState<string | null>(null);

  const isAdminRoute = pathname?.startsWith('/admin');

  useEffect(() => {
    if (isAdminRoute) return;

    const hasIndicator = document.cookie
      .split('; ')
      .some((c) => c === 'himali_admin_active=1');

    if (!hasIndicator) {
      setIsAdmin(false);
      return;
    }

    let cancelled = false;
    fetch('/api/admin/auth/me')
      .then((res) => {
        if (!cancelled) {
          if (res.ok) {
            setIsAdmin(true);
          } else {
            document.cookie = 'himali_admin_active=; path=/; max-age=0; SameSite=Lax';
            setIsAdmin(false);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setIsAdmin(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isAdminRoute]);

  useEffect(() => {
    if (!isAdmin || !pathname?.startsWith('/product/')) {
      setProductId(null);
      return;
    }

    const parts = pathname.split('/').filter(Boolean);
    const slug = parts[1];
    if (!slug) return;

    let cancelled = false;
    fetch(`/api/products/${encodeURIComponent(slug)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.product?.id) {
          setProductId(data.product.id);
        }
      })
      .catch(() => {
        if (!cancelled) setProductId(null);
      });

    return () => {
      cancelled = true;
    };
  }, [isAdmin, pathname]);

  if (isAdminRoute || !isAdmin) {
    return null;
  }

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        title="Open Admin Quick Bar"
        className="fixed bottom-20 sm:bottom-5 right-4 z-50 flex items-center gap-1.5 rounded-full bg-[#064B32] text-white px-3.5 py-2 text-xs font-bold shadow-xl border border-[#E9BE54]/60 hover:bg-[#043624] transition-all"
      >
        <ShieldCheck className="h-4 w-4 text-[#E9BE54]" />
        <span>Admin</span>
        <ChevronRight className="h-3.5 w-3.5 text-[#E9BE54]" />
      </button>
    );
  }

  return (
    <div className="fixed bottom-20 sm:bottom-5 right-4 z-50 flex flex-wrap items-center gap-1.5 rounded-2xl bg-[#064B32]/95 backdrop-blur-md text-white px-2.5 py-2 text-xs shadow-2xl border border-[#E9BE54]/50 max-w-[calc(100vw-2rem)]">
      <div className="flex items-center gap-1.5 px-2 py-1 rounded-xl bg-white/10 text-[#E9BE54] font-bold">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
        <span className="hidden sm:inline">Admin Mode</span>
      </div>

      <Link
        href="/admin"
        className="flex items-center gap-1.5 rounded-xl bg-[#E9BE54] text-[#064B32] px-3 py-1.5 font-bold hover:bg-yellow-400 transition-colors"
      >
        <LayoutDashboard className="h-3.5 w-3.5 shrink-0" />
        <span>Admin Panel</span>
      </Link>

      <Link
        href="/admin/orders"
        className="flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-semibold text-emerald-100 hover:bg-white/15 hover:text-white transition-colors"
      >
        <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-[#E9BE54]" />
        <span>Orders</span>
      </Link>

      <Link
        href="/admin/products"
        className="hidden sm:flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-semibold text-emerald-100 hover:bg-white/15 hover:text-white transition-colors"
      >
        <Package className="h-3.5 w-3.5 shrink-0 text-[#E9BE54]" />
        <span>Products</span>
      </Link>

      {productId && (
        <Link
          href={`/admin/products/${productId}/edit`}
          className="flex items-center gap-1 rounded-xl bg-white/15 px-2.5 py-1.5 font-semibold text-white hover:bg-white/25 transition-colors"
        >
          <Pencil className="h-3.5 w-3.5 shrink-0 text-[#E9BE54]" />
          <span>Edit Product</span>
        </Link>
      )}

      <button
        type="button"
        onClick={() => setCollapsed(true)}
        aria-label="Minimize Admin Quick Bar"
        title="Minimize"
        className="p-1.5 rounded-xl text-emerald-200 hover:bg-white/15 hover:text-white transition-colors"
      >
        <Minimize2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
