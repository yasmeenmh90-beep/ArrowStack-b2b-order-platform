import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "./api";
import { useAuth } from "./auth";
import type { Cart } from "./types";

/** Keeps the sidebar's cart count in sync after any cart change. */
const CartCtx = createContext<{ count: number; refresh: () => void }>({ count: 0, refresh: () => {} });

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [count, setCount] = useState(0);
  const isCustomer = user?.role === "CUSTOMER";

  const refresh = useCallback(() => {
    if (!isCustomer) return setCount(0);
    api.get<Cart>("/cart")
      .then((c) => setCount(c.items.reduce((n, i) => n + i.quantity, 0)))
      .catch(() => setCount(0));
  }, [isCustomer]);

  useEffect(refresh, [refresh, user?.id]);

  return <CartCtx.Provider value={{ count, refresh }}>{children}</CartCtx.Provider>;
}

export const useCart = () => useContext(CartCtx);
