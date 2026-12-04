import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { logout } from "../actions";
import { AdminNav } from "./admin-nav";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin" }, robots: { index: false } };

// Todo el panel depende de la sesión: se renderiza en cada request
export const instant = false;

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const admin = await requireAdmin();
  return (
    <div className="flex min-h-full flex-1 flex-col bg-muted md:flex-row">
      <aside className="border-b border-border bg-surface md:sticky md:top-0 md:h-screen md:w-56 md:shrink-0 md:border-b-0 md:border-r">
        <div className="flex items-center justify-between gap-3 px-4 py-3 md:block md:py-5">
          <Link href="/admin" className="text-lg font-extrabold tracking-tight">
            <span className="text-primary">nalita</span>
            <span className="text-secondary">3d</span>{" "}
            <span className="text-xs font-semibold text-muted-foreground">admin</span>
          </Link>
          <form action={logout} className="md:hidden">
            <button className="text-xs font-medium text-muted-foreground hover:text-foreground">Salir</button>
          </form>
        </div>
        <AdminNav />
        <div className="hidden px-4 py-4 text-xs text-muted-foreground md:block">
          <p className="truncate">{admin.name}</p>
          <p className="truncate">{admin.email}</p>
          <div className="mt-3 flex gap-3">
            <Link href="/" className="font-medium hover:text-foreground">Ver tienda</Link>
            <form action={logout}>
              <button className="font-medium hover:text-foreground">Salir</button>
            </form>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
    </div>
  );
}
