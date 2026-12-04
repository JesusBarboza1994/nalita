/**
 * Colores de filamento para personalizar piezas en 3D.
 *
 * La lista real vive en MongoDB (colección `filaments`) y se gestiona desde el
 * admin. La app la carga en el layout y la registra con `setFilaments` (en el
 * servidor y en el navegador). La lista de abajo es sólo el valor inicial y la
 * que usa `pnpm db:seed` para crear los filamentos la primera vez.
 */
export interface Filament {
  id: string;
  name: string;
  hex: string;
  /** false = no se fabrica con este color (se sigue usando para mostrar pedidos viejos) */
  active?: boolean;
}

export const seedFilaments: Filament[] = [
  { id: "negro", name: "Negro", hex: "#1A1A1A" },
  { id: "blanco", name: "Blanco", hex: "#F5F2EA" },
  { id: "blanco-frio", name: "Blanco frío", hex: "#EAF1F6" },
  { id: "beige-claro", name: "Beige claro", hex: "#F1D9C4" },
  { id: "marron-madera", name: "Marrón madera", hex: "#B5865B" },
  { id: "marron-oscuro", name: "Marrón oscuro", hex: "#6F5034" },
  { id: "gris", name: "Gris", hex: "#5E6673" },
  { id: "rojo", name: "Rojo", hex: "#C12E1F" },
  { id: "naranja", name: "Naranja", hex: "#FF6A13" },
  { id: "dorado", name: "Dorado", hex: "#E4BD68" },
  { id: "rosado-pastel", name: "Rosado pastel", hex: "#F4B8CB" },
  { id: "verde-oscuro", name: "Verde oscuro", hex: "#2E5E3E" },
  { id: "verde-oliva", name: "Verde oliva", hex: "#68724D" },
  { id: "verde-salvia", name: "Verde salvia", hex: "#A3AF8F" },
  { id: "terracota", name: "Terracota", hex: "#D9937A" },
];

/** Lista vigente (live binding: se reemplaza con setFilaments) */
export let filaments: Filament[] = seedFilaments;

export function setFilaments(list: Filament[]) {
  filaments = list;
}

export function getFilament(id: string) {
  return filaments.find((f) => f.id === id);
}

/** Filamentos con los que se puede fabricar */
export function activeFilaments() {
  return filaments.filter((f) => f.active !== false);
}
