import { randomUUID } from "node:crypto";
import sharp from "sharp";

import {
  errorResponse,
  isAuthorizedAdminRequest,
} from "../../../../lib/admin-api";
import {
  getStorageBucketName,
  getStoreSlug,
  getSupabaseAdminClient,
} from "../../../../lib/supabase";

export const runtime = "nodejs";

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

function getValidatedStoreSlug() {
  const slug = getStoreSlug();
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(slug)) {
    throw new Error("STORE_SLUG debe contener solo minúsculas, números y guiones.");
  }
  return slug;
}

export async function POST(request: Request) {
  if (!isAuthorizedAdminRequest(request)) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (
    Number.isFinite(contentLength) &&
    contentLength > MAX_UPLOAD_BYTES + 64 * 1024
  ) {
    return Response.json(
      { error: "La imagen debe pesar como máximo 4 MB." },
      { status: 413 },
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return Response.json({ error: "Selecciona un archivo WebP." }, { status: 400 });
    }
    if (file.type !== "image/webp" || file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
      return Response.json(
        { error: "La imagen debe ser WebP y pesar como máximo 4 MB." },
        { status: 400 },
      );
    }

    const imageBuffer = Buffer.from(await file.arrayBuffer());
    const metadata = await sharp(imageBuffer, { limitInputPixels: 20_000_000 }).metadata();
    if (
      metadata.format !== "webp" ||
      !metadata.width ||
      !metadata.height ||
      metadata.width > 900 ||
      metadata.height > 900
    ) {
      return Response.json(
        { error: "La imagen debe ser WebP y no superar 900 × 900 píxeles." },
        { status: 400 },
      );
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) throw new Error("Supabase no está configurado.");

    const storeSlug = getValidatedStoreSlug();
    const objectPath = `${storeSlug}/${randomUUID()}.webp`;
    const { error } = await supabase.storage
      .from(getStorageBucketName())
      .upload(objectPath, imageBuffer, {
        contentType: "image/webp",
        cacheControl: "31536000",
        upsert: false,
      });

    if (error) throw error;

    const { data } = supabase.storage
      .from(getStorageBucketName())
      .getPublicUrl(objectPath);

    return Response.json({ imageUrl: data.publicUrl, objectPath }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request) {
  if (!isAuthorizedAdminRequest(request)) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }

  try {
    const body = await request.json();
    const storeSlug = getValidatedStoreSlug();
    const bucketName = getStorageBucketName();
    let objectPath = typeof body.objectPath === "string" ? body.objectPath : "";

    if (typeof body.imageUrl === "string") {
      const supabaseUrl =
        process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
      if (!supabaseUrl) throw new Error("Supabase no está configurado.");

      const imageUrl = new URL(body.imageUrl);
      const storageOrigin = new URL(supabaseUrl).origin;
      const publicPrefix = `/storage/v1/object/public/${bucketName}/`;
      if (
        imageUrl.origin !== storageOrigin ||
        !imageUrl.pathname.startsWith(publicPrefix)
      ) {
        return Response.json({ deleted: false, skipped: true });
      }

      objectPath = decodeURIComponent(
        imageUrl.pathname.slice(publicPrefix.length),
      );
    }

    const pathParts = objectPath.split("/");
    if (
      pathParts.length !== 2 ||
      pathParts[0] !== storeSlug ||
      !/^[a-zA-Z0-9_-]{1,120}\.webp$/.test(pathParts[1])
    ) {
      return Response.json({ error: "Ruta de imagen inválida para esta tienda." }, { status: 400 });
    }

    const supabase = getSupabaseAdminClient();
    if (!supabase) throw new Error("Supabase no está configurado.");

    const { data: publicUrl } = supabase.storage
      .from(bucketName)
      .getPublicUrl(objectPath);
    const { count, error: referenceError } = await supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("store_slug", storeSlug)
      .eq("imagen", publicUrl.publicUrl);
    if (referenceError) throw referenceError;
    if ((count ?? 0) > 0) {
      return Response.json({ deleted: false, skipped: true });
    }

    const { error } = await supabase.storage
      .from(bucketName)
      .remove([objectPath]);
    if (error) throw error;

    return Response.json({ deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
