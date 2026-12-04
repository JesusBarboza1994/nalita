"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/admin", label: "📦 Pedidos" },
  { href: "/admin/produccion", label: "🖨️ Producción" },
  { href: "/admin/inventario", label: "🏬 Inventario" },
  { href: "/admin/productos", label: "🏷️ Productos" },
  { href: "/admin/filamentos", label: "🎨 Filamentos" },
];

export function AdminNav() {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/admin" ? pathname === "/admin" || pathname.startsWith("/admin/pedidos") : pathname.startsWith(href);
  return (
    <nav className="no-scrollbar flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:px-2 md:pb-0">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
            isActive(l.href) ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
