import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let adminClient: SupabaseClient | null = null;

export function getSupabaseAdminClient(): SupabaseClient | null {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) return null;

  adminClient ??= createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  return adminClient;
}

export function getStoreSlug(): string {
  return process.env.STORE_SLUG ?? "luxurysport";
}

export function getStorageBucketName(): string {
  return process.env.SUPABASE_STORAGE_BUCKET ?? "product-images";
}

export type StoreSettings = {
  store_slug: string;
  store_name: string;
  whatsapp_number: string;
  currency_code: string;
  currency_locale: string;
  is_open: boolean;
};

export type StoreCategory = {
  id: string;
  slug: string;
  name: string;
  display_order: number;
  is_active: boolean;
  is_featured: boolean;
};

export type StoreProduct = {
  id: string;
  category_id: string;
  sort_order: number;
  nombre: string;
  equipo: string;
  jugador?: string;
  tipo?: string;
  precio: number;
  imagen: string;
  tallas: string[];
  tallasDisponibles: string[];
  disponible: boolean;
  descripcion?: string;
  is_active: boolean;
};

export type StoreData = {
  settings: StoreSettings;
  categories: StoreCategory[];
  products: StoreProduct[];
  error?: string;
};

export function getFallbackSettings(): StoreSettings {
  return {
    store_slug: getStoreSlug(),
    store_name: process.env.STORE_NAME ?? "Luxury Sport",
    whatsapp_number:
      process.env.NEXT_PUBLIC_WHATSAPP_PHONE_NUMBER ?? "584149574838",
    currency_code: process.env.STORE_CURRENCY_CODE ?? "USD",
    currency_locale: process.env.STORE_CURRENCY_LOCALE ?? "en-US",
    is_open: true,
  };
}

export async function getStoreData(): Promise<StoreData> {
  const settings = getFallbackSettings();
  const supabase = getSupabaseAdminClient();

  if (!supabase) {
    return {
      settings,
      categories: [],
      products: [],
      error:
        "Supabase no está configurado. Agrega SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno del servidor.",
    };
  }

  try {
    const slug = getStoreSlug();
    const [settingsResult, categoriesResult] = await Promise.all([
      supabase
        .from("store_settings")
        .select("*")
        .eq("store_slug", slug)
        .maybeSingle(),
      supabase
        .from("categories")
        .select("*")
        .eq("store_slug", slug)
        .eq("is_active", true)
        .order("display_order", { ascending: true })
        .order("name", { ascending: true }),
    ]);

    if (settingsResult.error) throw settingsResult.error;
    if (categoriesResult.error) throw categoriesResult.error;

    const categories = (categoriesResult.data ?? []) as StoreCategory[];
    const activeCategoryIds = categories.map((category) => category.id);
    let products: StoreProduct[] = [];

    if (activeCategoryIds.length > 0) {
      const productsResult = await supabase
        .from("products")
        .select("*")
        .eq("store_slug", slug)
        .eq("is_active", true)
        .in("category_id", activeCategoryIds)
        .order("created_at", { ascending: true });

      if (productsResult.error) throw productsResult.error;

      const namesById = new Map(
        categories.map((category) => [category.id, category.name]),
      );
      products = (productsResult.data ?? []).map((product) => ({
        ...product,
        equipo: namesById.get(product.category_id) ?? "",
        jugador: product.jugador || undefined,
        tipo: product.tipo || undefined,
        descripcion: product.descripcion || undefined,
        tallas: product.sizes ?? [],
        tallasDisponibles: product.available_sizes ?? [],
        disponible:
          product.is_available &&
          (product.available_sizes?.length ?? 0) > 0,
      })) as StoreProduct[];
      const categoryOrder = new Map(
        categories.map((category, index) => [category.id, index]),
      );
      products.sort(
        (a, b) =>
          (categoryOrder.get(a.category_id) ?? Number.MAX_SAFE_INTEGER) -
            (categoryOrder.get(b.category_id) ?? Number.MAX_SAFE_INTEGER) ||
          a.sort_order - b.sort_order,
      );
    }

    return {
      settings: settingsResult.data
        ? (settingsResult.data as StoreSettings)
        : settings,
      categories,
      products,
    };
  } catch (error) {
    console.error("[LuxurySport] No se pudo leer el catálogo de Supabase.", error);
    return {
      settings,
      categories: [],
      products: [],
      error:
        error instanceof Error
          ? `No se pudo cargar el catálogo de Supabase: ${error.message}`
          : "No se pudo cargar el catálogo de Supabase.",
    };
  }
}

export async function getAdminDashboardData() {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error(
      "Supabase no está configurado. Configura SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  const slug = getStoreSlug();
  const [settingsResult, categoriesResult, productsResult] = await Promise.all([
    supabase
      .from("store_settings")
      .select("*")
      .eq("store_slug", slug)
      .maybeSingle(),
    supabase
      .from("categories")
      .select("*")
      .eq("store_slug", slug)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("products")
      .select("*")
      .eq("store_slug", slug)
      .order("created_at", { ascending: false }),
  ]);

  if (settingsResult.error) throw settingsResult.error;
  if (categoriesResult.error) throw categoriesResult.error;
  if (productsResult.error) throw productsResult.error;

  const categories = (categoriesResult.data ?? []) as StoreCategory[];
  const namesById = new Map(
    categories.map((category) => [category.id, category.name]),
  );
  const products = (productsResult.data ?? []).map((product) => ({
    ...product,
    equipo: namesById.get(product.category_id) ?? "",
    jugador: product.jugador || "",
    tipo: product.tipo || "",
    descripcion: product.descripcion || "",
    tallas: product.sizes ?? [],
    tallasDisponibles: product.available_sizes ?? [],
    disponible:
      product.is_available && (product.available_sizes?.length ?? 0) > 0,
  })) as StoreProduct[];
  const categoryOrder = new Map(
    categories.map((category, index) => [category.id, index]),
  );
  products.sort(
    (a, b) =>
      (categoryOrder.get(a.category_id) ?? Number.MAX_SAFE_INTEGER) -
        (categoryOrder.get(b.category_id) ?? Number.MAX_SAFE_INTEGER) ||
      a.sort_order - b.sort_order,
  );

  return {
    settings: settingsResult.data
      ? (settingsResult.data as StoreSettings)
      : getFallbackSettings(),
    categories,
    products,
  };
}
