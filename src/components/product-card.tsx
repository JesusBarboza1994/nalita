import Link from "next/link";
import { Price } from "@/components/price";
import { ProductImage } from "@/components/product-image";
import { discountPercent, getPriceRange, isProductAvailable } from "@/lib/product-utils";
import type { Product } from "@/lib/types";

/** Dato corto y útil bajo el precio (no la descripción completa) */
function cardNote(product: Product) {
  const colorOption = product.options.find((o) => o.name.toLowerCase() === "color");
  if (colorOption && colorOption.values.length > 1) return `${colorOption.values.length} colores`;
  if (product.model3d?.nameMount || product.labelOption) return "Lleva el nombre que elijas";
  if (product.model3d?.parts.some((p) => p.editable)) return "Eliges los colores";
  return undefined;
}

export function ProductCard({ product }: { product: Product }) {
  const { min, max } = getPriceRange(product);
  const compareAt = min === product.price ? product.compareAtPrice : undefined;
  const discount = discountPercent(min, compareAt);
  const available = isProductAvailable(product);
  const note = cardNote(product);

  return (
    <Link href={`/producto/${product.slug}`} className="group flex flex-col gap-1">
      <div className="relative mb-2 overflow-hidden rounded-brand bg-muted">
        <ProductImage image={product.images[0]} aspect="portrait" className="transition duration-500 group-hover:scale-[1.03]" />
        {(discount > 0 || !available) && (
          <span className="absolute left-2 top-2 rounded-sm bg-surface/90 px-2 py-0.5 text-xs font-medium">
            {!available ? "Agotado" : `-${discount}%`}
          </span>
        )}
      </div>
      <h3 className="text-[15px] font-medium leading-snug underline-offset-4 group-hover:underline">{product.name}</h3>
      <Price price={min} compareAtPrice={compareAt} from={min !== max} />
      {note && <p className="text-[13px] text-muted-foreground">{note}</p>}
    </Link>
  );
}

export function ProductGrid({ products }: { products: Product[] }) {
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:grid-cols-3 lg:grid-cols-4">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  );
}
