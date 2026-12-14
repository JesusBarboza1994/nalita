import type { Metadata } from "next";
import { Figtree, Geist_Mono } from "next/font/google";
import { siteConfig } from "@/config/site";
import { FilamentsSync } from "@/components/filaments-sync";
import { getFilaments } from "@/lib/catalog";
import "./globals.css";

const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name} · ${siteConfig.tagline}`,
    template: `%s · ${siteConfig.name}`,
  },
  description: siteConfig.description,
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${figtree.variable} ${geistMono.variable} h-full antialiased`}
    >
      {/* Extensiones del navegador (ej. ColorZilla: cz-shortcut-listen) agregan atributos al body antes de hidratar */}
      <body className="flex min-h-full flex-col font-sans" suppressHydrationWarning>
        <FilamentsSync filaments={await getFilaments()} />
        {children}
      </body>
    </html>
  );
}
