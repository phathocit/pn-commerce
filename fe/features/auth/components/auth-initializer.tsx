'use client';

import { useEffect } from 'react';

import { authSessionController } from '../services/auth-session.controller';
import { useAuthStore } from '../stores/auth.store';
import { useCartStore } from '@/store/use-cart-store';
import { useCustomerWishlist } from '@/store/use-customer-wishlist';

export function AuthInitializer() {
  useEffect(() => {
    let previousIdentity = 'loading';
    const unsubscribe = useAuthStore.subscribe((state) => {
      const identity =
        state.status === 'authenticated'
          ? `user:${state.user?.id ?? 'unknown'}`
          : state.status;
      if (identity === previousIdentity) return;
      previousIdentity = identity;
      if (state.status === 'authenticated' || state.status === 'anonymous') {
        void useCartStore.getState().syncWithServer();
      }
      if (state.status === 'authenticated' && state.user?.id) {
        void useCustomerWishlist.getState().load(state.user.id);
      } else {
        useCustomerWishlist.getState().clear();
      }
    });
    const syncCartWhenOnline = () => {
      void useCartStore.getState().syncWithServer();
    };
    window.addEventListener('online', syncCartWhenOnline);

    void authSessionController.start().then(() => {
      void useCartStore.getState().syncWithServer();
    });

    return () => {
      unsubscribe();
      window.removeEventListener('online', syncCartWhenOnline);
      authSessionController.cleanupListeners();
    };
  }, []);

  return null;
}
