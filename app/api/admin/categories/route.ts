import {
  categorySlug,
  errorResponse,
  isAuthorizedAdminRequest,
  revalidateStoreRoutes,
} from "../../../../lib/admin-api";
import { getStoreSlug, getSupabaseAdminClient } from "../../../../lib/supabase";

export async function POST(request: Request) {
  if (!isAuthorizedAdminRequest(request)) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const displayOrder = Number(body.display_order);
    if (
      !name ||
      name.length > 100 ||
      !Number.isInteger(displayOrder) ||
      displayOrder < 0 ||
      typeof body.is_active !== "boolean" ||
      typeof body.is_featured !== "boolean"
    ) {
      return Response.json({ error: "Datos de categoría inválidos." }, { status: 400 });
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) throw new Error("Supabase no está configurado.");
    const { data, error } = await supabase.rpc(
      "admin_save_category_with_order",
      {
        p_store_slug: getStoreSlug(),
        p_id: null,
        p_slug: categorySlug(name),
        p_name: name,
        p_display_order: displayOrder,
        p_is_active: body.is_active,
        p_is_featured: body.is_featured,
      },
    );
    if (error) throw error;
    const category = Array.isArray(data) ? data[0] : data;
    if (!category) throw new Error("No se pudo guardar la categoría.");
    revalidateStoreRoutes();
    const { data: orderedCategories, error: orderError } = await supabase
      .from("categories")
      .select("*")
      .eq("store_slug", getStoreSlug())
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (orderError) throw orderError;
    return Response.json(
      { category, orderedCategories: orderedCategories ?? [] },
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
