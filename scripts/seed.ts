import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";

loadEnvConfig(process.cwd());

const storeSlug = process.env.STORE_SLUG ?? "luxurysport";
const storeName = process.env.STORE_NAME ?? "Luxury Sport";
const currencyCode = process.env.STORE_CURRENCY_CODE ?? "USD";
const currencyLocale = process.env.STORE_CURRENCY_LOCALE ?? "en-US";
const whatsappNumber = (process.env.NEXT_PUBLIC_WHATSAPP_PHONE_NUMBER ?? "584149574838")
  .replace(/\D/g, "");
const supabaseUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const sheetsUrl = process.env.NEXT_PUBLIC_GOOGLE_SHEETS_URL;
const storageBucket = process.env.SUPABASE_STORAGE_BUCKET ?? "product-images";

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("Configura SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY antes de ejecutar el seed.");
}
if (!/^\d{8,15}$/.test(whatsappNumber)) {
  throw new Error("NEXT_PUBLIC_WHATSAPP_PHONE_NUMBER debe ser un teléfono internacional de 8 a 15 dígitos.");
}
if (!sheetsUrl) {
  throw new Error("Configura NEXT_PUBLIC_GOOGLE_SHEETS_URL para importar el catálogo actual.");
}

type SheetProduct = {
  id?: unknown;
  nombre?: unknown;
  equipo?: unknown;
  jugador?: unknown;
  tipo?: unknown;
  precio?: unknown;
  imagen?: unknown;
  tallas?: unknown;
  tallasDisponibles?: unknown;
  Tallas_Disponibles?: unknown;
  tallas_disponibles?: unknown;
  disponible?: unknown;
  descripcion?: unknown;
};

const parseSizes = (raw: unknown): string[] => {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map((size) => String(size).trim().toUpperCase()).filter(Boolean))];
  }
  if (typeof raw !== "string") return [];
  return [...new Set(raw.split(/[,;/]+/).map((size) => size.trim().toUpperCase()).filter(Boolean))];
};

const slugify = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "categoria";

const buildName = (row: SheetProduct, team: string) =>
  String(row.nombre ?? "").trim() ||
  [
    String(row.jugador ?? "").trim(),
    team,
    String(row.tipo ?? "").trim(),
  ]
    .filter(Boolean)
    .join(" - ");

function isManagedStorageImage(image: string): boolean {
  try {
    const url = new URL(image);
    const projectUrl = new URL(supabaseUrl as string);
    return (
      url.origin === projectUrl.origin &&
      url.pathname.startsWith(
        `/storage/v1/object/public/${storageBucket}/${storeSlug}/`,
      )
    );
  } catch {
    return false;
  }
}

function isRetiredImageHost(image: string): boolean {
  try {
    const hostname = new URL(image).hostname.toLowerCase();
    return hostname === "i.postimg.cc" || hostname.endsWith(".postimg.cc");
  } catch {
    return false;
  }
}

async function seed() {
  const response = await fetch(sheetsUrl);
  if (!response.ok) {
    throw new Error(`Google Sheets respondió HTTP ${response.status}.`);
  }
  const sheetData = (await response.json()) as {
    ok?: boolean;
    products?: SheetProduct[];
  };
  if (!sheetData.ok || !Array.isArray(sheetData.products)) {
    throw new Error("Google Sheets no devolvió un catálogo válido (ok:true y products).");
  }

  const rows = sheetData.products.filter(
    (row) => String(row.equipo ?? "").trim(),
  );
  const teams = [...new Set(rows.map((row) => String(row.equipo).trim()))];
  const usedSlugs = new Set<string>();
  const categories = teams.map((name, index) => {
    const baseSlug = slugify(name);
    let slug = baseSlug;
    let suffix = 2;
    while (usedSlugs.has(slug)) {
      slug = `${baseSlug}-${suffix}`;
      suffix += 1;
    }
    usedSlugs.add(slug);
    return {
      store_slug: storeSlug,
      slug,
      name,
      display_order: index,
      is_active: true,
      is_featured: false,
    };
  });

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { error: settingsError } = await supabase
    .from("store_settings")
    .upsert(
      {
        store_slug: storeSlug,
        store_name: storeName,
        whatsapp_number: whatsappNumber,
        currency_code: currencyCode,
        currency_locale: currencyLocale,
        is_open: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "store_slug", ignoreDuplicates: true },
    );
  if (settingsError) throw settingsError;

  if (categories.length === 0) {
    console.warn("El catálogo actual no contiene productos; se creó solo la configuración.");
    return;
  }

  const { data: savedCategories, error: categoriesError } = await supabase
    .from("categories")
    .upsert(categories, { onConflict: "store_slug,slug" })
    .select("id, name");
  if (categoriesError) throw categoriesError;

  const categoryIds = new Map(
    (savedCategories ?? []).map((category) => [category.name, category.id]),
  );
  const { data: existingProducts, error: existingProductsError } = await supabase
    .from("products")
    .select("id,imagen,category_id,sort_order")
    .eq("store_slug", storeSlug);
  if (existingProductsError) throw existingProductsError;
  const existingProductsById = new Map(
    (existingProducts ?? []).map((product) => [product.id, product]),
  );
  const existingImages = new Map(
    (existingProducts ?? []).map((product) => [product.id, product.imagen]),
  );
  const nextOrderByCategory = new Map<string, number>();
  (existingProducts ?? []).forEach((product) => {
    const categoryId = String(product.category_id);
    nextOrderByCategory.set(
      categoryId,
      Math.max(
        nextOrderByCategory.get(categoryId) ?? 0,
        Number(product.sort_order) + 1,
      ),
    );
  });
  const productsById = new Map<
    string,
    Record<string, unknown>
  >();
  let skippedRetiredImageCount = 0;

  rows.forEach((row, index) => {
    const team = String(row.equipo).trim();
    const productId = String(row.id ?? "").trim() || `${slugify(team)}-${index + 1}`;
    const sizes = parseSizes(row.tallas);
    const availableSizes = parseSizes(
      row.tallasDisponibles ??
        row.Tallas_Disponibles ??
        row.tallas_disponibles,
    );
    const currentImage = existingImages.get(productId) ?? "";
    const categoryId = categoryIds.get(team);
    const existingProduct = existingProductsById.get(productId);
    const sortOrder =
      existingProduct && existingProduct.category_id === categoryId
        ? Number(existingProduct.sort_order)
        : nextOrderByCategory.get(categoryId ?? "") ?? 0;
    if (!existingProduct || existingProduct.category_id !== categoryId) {
      nextOrderByCategory.set(
        categoryId ?? "",
        sortOrder + 1,
      );
    }
    const sourceImage = String(row.imagen ?? "").trim();
    let image = currentImage;
    if (!isManagedStorageImage(currentImage)) {
      if (isRetiredImageHost(sourceImage)) {
        image = "";
        skippedRetiredImageCount += 1;
      } else {
        image = sourceImage;
      }
    }

    productsById.set(productId, {
      store_slug: storeSlug,
      id: productId,
      category_id: categoryId,
      sort_order: sortOrder,
      nombre: buildName(row, team),
      jugador: String(row.jugador ?? "").trim(),
      tipo: String(row.tipo ?? "").trim(),
      precio: Number(row.precio ?? 0) || 0,
      imagen: image,
      sizes: sizes.length > 0 ? sizes : ["S", "M", "L", "XL"],
      available_sizes: availableSizes,
      is_available:
        row.disponible === false ? false : availableSizes.length > 0,
      is_active: true,
      descripcion: String(row.descripcion ?? "").trim(),
      updated_at: new Date().toISOString(),
    });
  });

  const products = [...productsById.values()];
  if (products.some((product) => !product.category_id)) {
    throw new Error("No se pudo asociar uno o más productos a su categoría.");
  }

  const { error: productsError } = await supabase
    .from("products")
    .upsert(products, { onConflict: "store_slug,id" });
  if (productsError) throw productsError;

  console.log(
    `Seed completado para ${storeSlug}: ${categories.length} categorías y ${products.length} productos.`,
  );
  if (skippedRetiredImageCount > 0) {
    console.warn(
      `${skippedRetiredImageCount} imágenes del host retirado se omitieron; súbelas desde /admin.`,
    );
  }
}

seed().catch((error: unknown) => {
  console.error("No se pudo completar el seed:", error);
  process.exitCode = 1;
});
