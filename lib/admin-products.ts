import type { SupabaseClient } from "@supabase/supabase-js";

import type { StoreProduct } from "./supabase";

import { parseStringArray } from "./admin-api";

/**
 * Normaliza el nombre de la categoría para detectar "Urbano" de forma robusta:
 * - Ignora mayúsculas/minúsculas
 * - Elimina tildes (NFD + regex)
 * - Elimina espacios al inicio/final
 * - Compara contra "urbano"
 */
export function isUrbanCategoryName(name: string): boolean {
  if (!name || typeof name !== "string") return false;
  const normalized = name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return normalized === "urbano";
}

export function parseProductBody(body: Record<string, unknown>) {
  const nombre = typeof body.nombre === "string" ? body.nombre.trim() : "";
  const categoryId =
    typeof body.category_id === "string" ? body.category_id.trim() : "";
  const precio = Number(body.precio);
  const sortOrder = Number(body.sort_order);
  const sizes = parseStringArray(body.tallas);
  const availableSizes = parseStringArray(body.tallasDisponibles);
  const imagen = typeof body.imagen === "string" ? body.imagen.trim() : "";
  const jugador = typeof body.jugador === "string" ? body.jugador.trim() : "";
  const tipo = typeof body.tipo === "string" ? body.tipo.trim() : "";
  const descripcion =
    typeof body.descripcion === "string" ? body.descripcion.trim() : "";

  if (
    !nombre ||
    nombre.length > 160 ||
    !categoryId ||
    !Number.isInteger(sortOrder) ||
    sortOrder < 0 ||
    sortOrder > 100_000 ||
    !Number.isFinite(precio) ||
    precio < 0 ||
    precio > 1_000_000_000 ||
    !sizes ||
    !availableSizes ||
    availableSizes.some((size) => !sizes.includes(size)) ||
    imagen.length > 2048 ||
    jugador.length > 100 ||
    tipo.length > 100 ||
    descripcion.length > 1000 ||
    typeof body.disponible !== "boolean" ||
    typeof body.is_active !== "boolean"
  ) {
    return null;
  }

  return {
    category_id: categoryId,
    sort_order: sortOrder,
    nombre,
    jugador,
    tipo,
    precio,
    imagen,
    sizes,
    available_sizes: availableSizes,
    is_available: body.disponible,
    is_active: body.is_active,
    descripcion,
    updated_at: new Date().toISOString(),
  };
}

export function toAdminProduct(
  row: Record<string, unknown>,
  categoryName: string,
): StoreProduct {
  const sizes = Array.isArray(row.sizes) ? row.sizes.map(String) : [];
  const availableSizes = Array.isArray(row.available_sizes)
    ? row.available_sizes.map(String)
    : [];
  const available = row.is_available === true && availableSizes.length > 0;
  const isUrban = isUrbanCategoryName(categoryName);

  return {
    id: String(row.id),
    category_id: String(row.category_id),
    sort_order: Number(row.sort_order ?? 0),
    nombre: String(row.nombre ?? ""),
    equipo: categoryName,
    jugador: isUrban ? undefined : (String(row.jugador ?? "") || undefined),
    tipo: String(row.tipo ?? "") || undefined,
    precio: Number(row.precio),
    imagen: String(row.imagen ?? ""),
    tallas: sizes,
    tallasDisponibles: availableSizes,
    disponible: available,
    descripcion: String(row.descripcion ?? "") || undefined,
    is_active: row.is_active === true,
  };
}

export async function getOrderedAdminProducts(
  supabase: SupabaseClient,
  storeSlug: string,
  categoryIds: string[],
): Promise<StoreProduct[]> {
  const uniqueCategoryIds = [...new Set(categoryIds)];
  if (uniqueCategoryIds.length === 0) return [];

  const [productsResult, categoriesResult] = await Promise.all([
    supabase
      .from("products")
      .select("*")
      .eq("store_slug", storeSlug)
      .in("category_id", uniqueCategoryIds)
      .order("category_id", { ascending: true })
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("categories")
      .select("id, name")
      .eq("store_slug", storeSlug)
      .in("id", uniqueCategoryIds),
  ]);
  if (productsResult.error) throw productsResult.error;
  if (categoriesResult.error) throw categoriesResult.error;

  const categoryNames = new Map(
    (categoriesResult.data ?? []).map((category) => [
      String(category.id),
      String(category.name),
    ]),
  );

  return (productsResult.data ?? []).map((row) =>
    toAdminProduct(
      row as Record<string, unknown>,
      categoryNames.get(String(row.category_id)) ?? "",
    ),
  );
}
