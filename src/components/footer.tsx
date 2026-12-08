import Link from "next/link";
import { siteConfig } from "@/config/site";
import { WhatsAppIcon } from "@/components/icons";
import { whatsappLink } from "@/lib/whatsapp";

export function Footer() {
  return (
    <footer className="mt-20 border-t border-border">
      <div className="container-page grid gap-8 py-10 text-sm sm:grid-cols-[1.4fr_1fr_1fr]">
        <div className="max-w-xs">
          <p className="text-lg font-bold">{siteConfig.name}</p>
          <p className="mt-2 text-muted-foreground">{siteConfig.tagline}.</p>
        </div>
        <div>
          <p className="font-semibold">Cómo pedir</p>
          <ol className="mt-2 list-decimal space-y-1 pl-4 text-muted-foreground">
            <li>Eliges tus productos y colores</li>
            <li>Completas tus datos de entrega</li>
            <li>Confirmamos el pedido por WhatsApp</li>
            <li>Coordinamos la entrega y el pago</li>
          </ol>
        </div>
        <div>
          <p className="font-semibold">Contacto</p>
          <div className="mt-2 flex flex-col gap-2 text-muted-foreground">
            <a href={whatsappLink(`¡Hola ${siteConfig.name}!`)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 hover:text-foreground">
              <WhatsAppIcon width={16} height={16} /> WhatsApp
            </a>
            <a href={siteConfig.social.instagram} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">
              Instagram
            </a>
            <Link href="/productos" className="hover:text-foreground">Todos los productos</Link>
          </div>
        </div>
      </div>
      <p className="container-page border-t border-border py-4 text-xs text-muted-foreground">© {siteConfig.name}</p>
    </footer>
  );
}
