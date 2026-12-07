"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type NavLink = { href: string; label: string; highlighted?: boolean };

function List({ links, active }: { links: NavLink[]; active?: string | null }) {
  return (
    <ul className="no-scrollbar -mx-4 flex gap-5 overflow-x-auto px-4 sm:mx-0 sm:gap-7 sm:px-0">
      {links.map((l) => {
        const isActive = active === l.href;
        return (
          <li key={l.href} className="shrink-0">
            <Link
              href={l.href}
              aria-current={isActive ? "page" : undefined}
              className={`block border-b-2 py-2.5 text-[15px] transition-colors ${
                isActive
                  ? `font-medium ${l.highlighted ? "border-highlight text-highlight" : "border-primary text-foreground"}`
                  : `border-transparent hover:text-foreground ${l.highlighted ? "text-highlight" : "text-muted-foreground"}`
              }`}
            >
              {l.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function CategoryLinks({ links }: { links: NavLink[] }) {
  const pathname = usePathname();
  return <List links={links} active={pathname} />;
}

export function StaticCategoryLinks({ links }: { links: NavLink[] }) {
  return <List links={links} />;
}
