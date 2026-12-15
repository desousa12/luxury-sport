import {
  errorResponse,
  isAuthorizedAdminRequest,
  revalidateStoreRoutes,
} from "../../../../lib/admin-api";
import {
  getOrderedAdminProducts,
  isUrbanCategoryName,
  parseProductBody,
} from "../../../../lib/admin-products";
import { getStoreSlug, getSupabaseAdminClient } from "../../../../lib/supabase";

export async function POST(request: Request) {
  if (!isAuthorizedAdminRequest(request)) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsedProduct = parseProductBody(body);
    if (!parsedProduct) {
      return Response.json({ error: "Datos de producto inválidos." }, { status: 400 });
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) throw new Error("Supabase no está configurado.");
    const { data: category, error: categoryError } = await supabase
      .from("categories")
      .select("id, name")
      .eq("store_slug", getStoreSlug())
      .eq("id", parsedProduct.category_id)
      .maybeSingle();
    if (categoryError) throw categoryError;
    if (!category) {
      return Response.json({ error: "Categoría no encontrada." }, { status: 400 });
    }

    const product = {
      ...parsedProduct,
      jugador: isUrbanCategoryName(category.name) ? "" : parsedProduct.jugador,
    };
    const { data, error } = await supabase.rpc(
      "admin_save_product_with_order",
      {
        p_store_slug: getStoreSlug(),
        p_id: null,
        p_category_id: product.category_id,
        p_sort_order: product.sort_order,
        p_nombre: product.nombre,
        p_jugador: product.jugador,
        p_tipo: product.tipo,
        p_precio: product.precio,
        p_imagen: product.imagen,
        p_sizes: product.sizes,
        p_available_sizes: product.available_sizes,
        p_is_available: product.is_available,
        p_is_active: product.is_active,
        p_descripcion: product.descripcion,
      },
    );
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error("No se pudo guardar el producto.");
    revalidateStoreRoutes();

    const orderedProducts = await getOrderedAdminProducts(
      supabase,
      getStoreSlug(),
      [product.category_id],
    );
    const savedProduct = orderedProducts.find((item) => item.id === row.id);
    if (!savedProduct) throw new Error("No se pudo recuperar el producto guardado.");
    return Response.json(
      {
        product: savedProduct,
        orderedProducts,
      },
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
