import { loadEnvConfig } from "@next/env";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

loadEnvConfig(process.cwd());

const storeSlug = process.env.STORE_SLUG ?? "luxurysport";
const bucketName = process.env.SUPABASE_STORAGE_BUCKET ?? "product-images";
const supabaseUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const imageRoot = path.join(
  process.cwd(),
  "public",
  "images",
  "catalogo",
  "LuxurySport.Bqto",
);

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("Configura SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY antes de migrar imágenes.");
}
if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(storeSlug)) {
  throw new Error("STORE_SLUG debe contener solo minúsculas, números y guiones.");
}

type ProductRow = {
  id: string;
  imagen: string;
  category_id: string;
};

async function findImageFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) return findImageFiles(fullPath);
      return /\.(jpe?g|png|webp)$/i.test(entry.name) ? [fullPath] : [];
    }),
  );
  return nested.flat();
}

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function isAlreadyMigrated(imageUrl: string, storageOrigin: string) {
  try {
    const url = new URL(imageUrl);
    const prefix = `/storage/v1/object/public/${bucketName}/${storeSlug}/`;
    return (
      url.origin === storageOrigin &&
      url.pathname.startsWith(prefix) &&
      url.pathname.toLowerCase().endsWith(".webp")
    );
  } catch {
    return false;
  }
}

function resolveImagePath(
  product: ProductRow,
  categoryName: string,
  imageFiles: string[],
): string {
  const imageName = path.parse(path.basename(new URL(product.imagen).pathname)).name;
  const imageKey = normalize(imageName);
  const matches = imageFiles.filter(
    (filePath) => normalize(path.parse(filePath).name) === imageKey,
  );
  const categoryKey = normalize(categoryName);
  const categoryMatches = matches.filter((filePath) =>
    normalize(path.relative(imageRoot, filePath)).includes(categoryKey),
  );
  const result =
    categoryMatches.length === 1
      ? categoryMatches[0]
      : matches.length === 1
        ? matches[0]
        : null;

  if (!result) {
    throw new Error(
      `No se encontró una foto local única para el producto ${product.id}.`,
    );
  }
  return result;
}

async function migrateImages() {
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const storageOrigin = new URL(supabaseUrl).origin;
  const [{ data: products, error: productsError }, { data: categories, error: categoriesError }] =
    await Promise.all([
      supabase
        .from("products")
        .select("id,imagen,category_id")
        .eq("store_slug", storeSlug),
      supabase
        .from("categories")
        .select("id,name")
        .eq("store_slug", storeSlug),
    ]);

  if (productsError) throw productsError;
  if (categoriesError) throw categoriesError;

  const productRows = (products ?? []) as ProductRow[];
  const namesById = new Map((categories ?? []).map((category) => [category.id, category.name]));
  const imageFiles = await findImageFiles(imageRoot);
  const productsToMigrate = productRows.filter(
    (product) => !isAlreadyMigrated(product.imagen, storageOrigin),
  );
  const migrations = productsToMigrate.map((product) => {
    const categoryName = namesById.get(product.category_id);
    if (!categoryName) {
      throw new Error(`No se encontró la categoría del producto ${product.id}.`);
    }
    return {
      product,
      localPath: resolveImagePath(product, categoryName, imageFiles),
    };
  });

  if (migrations.length === 0) {
    console.log(`Las ${productRows.length} imágenes ya apuntan al bucket ${bucketName}.`);
    return;
  }

  const { data: buckets, error: listBucketsError } =
    await supabase.storage.listBuckets();
  if (listBucketsError) throw listBucketsError;
  const bucket = buckets.find((item) => item.name === bucketName);
  if (bucket && !bucket.public) {
    throw new Error(
      `El bucket ${bucketName} ya existe como privado. Hazlo público antes de migrar imágenes.`,
    );
  }
  if (!bucket) {
    const { error } = await supabase.storage.createBucket(bucketName, {
      public: true,
      fileSizeLimit: 4 * 1024 * 1024,
      allowedMimeTypes: ["image/webp"],
    });
    if (error) throw error;
  }

  const uploaded: Array<{
    product: ProductRow;
    imageUrl: string;
    originalBytes: number;
    webpBytes: number;
  }> = [];

  for (const migration of migrations) {
    const source = await readFile(migration.localPath);
    const originalBytes = (await stat(migration.localPath)).size;
    const webp = await sharp(source, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(900, 900, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82, effort: 5 })
      .toBuffer();
    const safeId = migration.product.id
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "-");
    const objectPath = `${storeSlug}/${safeId}.webp`;
    const { error } = await supabase.storage
      .from(bucketName)
      .upload(objectPath, webp, {
        contentType: "image/webp",
        cacheControl: "31536000",
        upsert: true,
      });

    if (error) throw error;
    const { data } = supabase.storage.from(bucketName).getPublicUrl(objectPath);
    uploaded.push({
      product: migration.product,
      imageUrl: data.publicUrl,
      originalBytes,
      webpBytes: webp.byteLength,
    });
  }

  for (const item of uploaded) {
    const { error } = await supabase
      .from("products")
      .update({
        imagen: item.imageUrl,
        updated_at: new Date().toISOString(),
      })
      .eq("store_slug", storeSlug)
      .eq("id", item.product.id);

    if (error) {
      throw new Error(
        `Se subió la imagen de ${item.product.id}, pero no se pudo actualizar su producto: ${error.message}`,
      );
    }
  }

  const originalTotal = uploaded.reduce((sum, item) => sum + item.originalBytes, 0);
  const webpTotal = uploaded.reduce((sum, item) => sum + item.webpBytes, 0);
  console.log(
    `Migradas ${uploaded.length}/${productRows.length} imágenes a ${bucketName}/${storeSlug}. ` +
      `${(originalTotal / 1024 / 1024).toFixed(1)} MB → ${(webpTotal / 1024 / 1024).toFixed(1)} MB WebP.`,
  );
}

migrateImages().catch((error: unknown) => {
  console.error("No se pudo completar la migración de imágenes:", error);
  process.exitCode = 1;
});
