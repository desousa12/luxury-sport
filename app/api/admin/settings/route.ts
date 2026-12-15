import {
  errorResponse,
  isAuthorizedAdminRequest,
  normalizedWhatsAppNumber,
  revalidateStoreRoutes,
} from "../../../../lib/admin-api";
import { getStoreSlug, getSupabaseAdminClient } from "../../../../lib/supabase";

export async function GET(request: Request) {
  if (!isAuthorizedAdminRequest(request)) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdminClient();
    if (!supabase) throw new Error("Supabase no está configurado.");

    const { data, error } = await supabase
      .from("store_settings")
      .select("*")
      .eq("store_slug", getStoreSlug())
      .maybeSingle();

    if (error) throw error;
    return Response.json({ settings: data });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request) {
  if (!isAuthorizedAdminRequest(request)) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const whatsappNumber = normalizedWhatsAppNumber(body.whatsapp_number);
    if (!whatsappNumber) {
      return Response.json(
        {
          error:
            "Ingresa un número internacional de 8 a 15 dígitos. Se permiten +, espacios, paréntesis o guiones.",
        },
        { status: 400 },
      );
    }

    const storeName =
      typeof body.store_name === "string" ? body.store_name.trim() : "";
    const currencyCode =
      typeof body.currency_code === "string"
        ? body.currency_code.trim().toUpperCase()
        : "";
    const currencyLocale =
      typeof body.currency_locale === "string"
        ? body.currency_locale.trim()
        : "";
    if (
      !storeName ||
      storeName.length > 100 ||
      !/^[A-Z]{3}$/.test(currencyCode) ||
      !/^[a-z]{2,3}(-[A-Z]{2})?$/.test(currencyLocale) ||
      typeof body.is_open !== "boolean"
    ) {
      return Response.json(
        { error: "Revisa nombre, moneda, formato y estado de la tienda." },
        { status: 400 },
      );
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) throw new Error("Supabase no está configurado.");

    const { data, error } = await supabase
      .from("store_settings")
      .upsert(
        {
          store_slug: getStoreSlug(),
          store_name: storeName,
          whatsapp_number: whatsappNumber,
          currency_code: currencyCode,
          currency_locale: currencyLocale,
          is_open: body.is_open,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "store_slug" },
      )
      .select("*")
      .single();

    if (error) throw error;
    revalidateStoreRoutes();
    return Response.json({ settings: data });
  } catch (error) {
    return errorResponse(error);
  }
}
