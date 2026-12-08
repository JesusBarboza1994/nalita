"use client";

import Link from "next/link";
import { CartIcon } from "@/components/icons";
import { useCart } from "@/lib/cart-store";

export function CartButton() {
  const { count } = useCart();
  return (
    <Link
      href="/carrito"
      className="relative inline-flex h-10 items-center justify-center gap-2 rounded-md px-2 text-sm hover:bg-muted"
      aria-label={`Carrito (${count} productos)`}
    >
      <CartIcon />
      <span className="hidden sm:inline">Carrito</span>
      {count > 0 && (
        <span className="absolute -right-1 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary sm:static px-1 text-[11px] font-bold text-primary-foreground">
          {count}
        </span>
      )}
    </Link>
  );
}
