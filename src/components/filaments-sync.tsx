"use client";

import { setFilaments, type Filament } from "@/config/filaments";

/**
 * Registra la lista de filamentos de la base de datos para el código de cliente
 * (selector de colores, visor 3D). Se renderiza en el layout antes que la página.
 */
export function FilamentsSync({ filaments }: { filaments: Filament[] }) {
  setFilaments(filaments);
  return null;
}
