import { activeFilaments, getFilament } from "@/config/filaments";
import type { Model3D, Model3DPart, PartColors } from "@/lib/types";

export function defaultColors(model?: Model3D): PartColors {
  return Object.fromEntries((model?.parts ?? []).map((p) => [p.id, p.defaultColor]));
}

export function editableParts(model?: Model3D) {
  return (model?.parts ?? []).filter((p) => p.editable);
}

/** Colores que se pueden elegir para una parte (el catálogo ya resolvió los bloqueos en `palette`) */
export function paletteFor(part: Model3DPart) {
  const active = activeFilaments();
  return part.palette ? active.filter((f) => part.palette!.includes(f.id)) : active;
}

export function filamentHex(id: string) {
  return getFilament(id)?.hex ?? "#cccccc";
}

/** 1 = opaco; menos de 1 en filamentos translúcidos */
export function filamentOpacity(id: string) {
  return getFilament(id)?.opacity ?? 1;
}

/** Sólo las partes cuyo color cambió respecto al original: [{ label: "Nariz", value: "Dorado" }] */
export function describeColors(model: Model3D | undefined, colors: PartColors | undefined) {
  if (!model || !colors) return [];
  return model.parts
    .filter((p) => colors[p.id] && colors[p.id] !== p.defaultColor)
    .map((p) => ({ label: p.label, value: getFilament(colors[p.id])?.name ?? colors[p.id] }));
}

export function colorsSummary(model: Model3D | undefined, colors: PartColors | undefined) {
  return describeColors(model, colors)
    .map((c) => `${c.label}: ${c.value}`)
    .join(", ");
}
