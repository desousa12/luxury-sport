import {
  errorResponse,
  isAuthorizedAdminRequest,
  revalidateStoreRoutes,
} from "../../../../../lib/admin-api";
import {
  getOrderedAdminProducts,
  isUrbanCategoryName,
  parseProductBody,
} from "../../../../../lib/admin-products";
import { getStoreSlug, getSupabaseAdminClient } from "../../../../../lib/supabase";

type RouteParams = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteParams) {
  if (!isAuthorizedAdminRequest(request)) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = await request.json();
    const parsedProduct = parseProductBody(body);
    if (!parsedProduct) {
      return Response.json({ error: "Datos de producto inválidos." }, { status: 400 });
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) throw new Error("Supabase no está configurado.");
    const { data: existingProduct, error: existingError } = await supabase
      .from("products")
      .select("category_id")
      .eq("store_slug", getStoreSlug())
      .eq("id", id)
      .maybeSingle();
    if (existingError) throw existingError;
    if (!existingProduct) {
      return Response.json({ error: "Producto no encontrado." }, { status: 404 });
    }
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
        p_id: id,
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
    if (!row) return Response.json({ error: "Producto no encontrado." }, { status: 404 });
    revalidateStoreRoutes();

    const orderedProducts = await getOrderedAdminProducts(
      supabase,
      getStoreSlug(),
      [existingProduct.category_id, product.category_id],
    );
    const savedProduct = orderedProducts.find((item) => item.id === id);
    if (!savedProduct) throw new Error("No se pudo recuperar el producto guardado.");
    return Response.json({ product: savedProduct, orderedProducts });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request, { params }: RouteParams) {
  if (!isAuthorizedAdminRequest(request)) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }

  try {
    const { id } = await params;
    const supabase = getSupabaseAdminClient();
    if (!supabase) throw new Error("Supabase no está configurado.");
    const { error } = await supabase
      .from("products")
      .delete()
      .eq("store_slug", getStoreSlug())
      .eq("id", id);

    if (error) throw error;
    revalidateStoreRoutes();
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
