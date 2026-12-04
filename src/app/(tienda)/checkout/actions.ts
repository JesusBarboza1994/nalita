"use server";

import { revalidateTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/catalog";
import { ORDERS_TAG } from "@/lib/orders/tags";
import { OrderError, placeOrder, type PlaceOrderInput } from "@/lib/orders/place-order";

export type PlaceOrderResult = { ok: true; code: string; link: string; total: number } | { ok: false; error: string };

export async function placeOrderAction(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  try {
    const result = await placeOrder(input);
    // El stock reservado puede cambiar la disponibilidad en la tienda y la cola del admin
    revalidateTag(CATALOG_TAG, "max");
    revalidateTag(ORDERS_TAG, "max");
    return { ok: true, ...result };
  } catch (err) {
    if (err instanceof OrderError) return { ok: false, error: err.message };
    console.error("Error al crear pedido", err);
    return { ok: false, error: "No pudimos registrar tu pedido. Intenta de nuevo o escríbenos por WhatsApp." };
  }
}
