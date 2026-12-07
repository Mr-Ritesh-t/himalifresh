'use client';

import React from 'react';
import { CartProvider } from '@/context/CartContext';
import { Toaster } from 'sonner';
import { MicrosoftClarity } from '@/components/analytics/MicrosoftClarity';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <CartProvider>
      <MicrosoftClarity />
      {children}
      <Toaster
        position="top-right"
        richColors
        closeButton
        duration={2500}
      />
    </CartProvider>
  );
}
