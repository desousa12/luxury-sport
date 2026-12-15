const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 900;

export async function compressImageToWebp(source: File): Promise<File> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(source.type)) {
    throw new Error("Selecciona una imagen JPG, PNG o WebP.");
  }
  if (source.size > MAX_FILE_SIZE_BYTES) {
    throw new Error("La imagen original debe pesar menos de 15 MB.");
  }
  if (typeof createImageBitmap !== "function") {
    throw new Error("Este navegador no permite procesar imágenes. Prueba otro navegador.");
  }

  const bitmap = await createImageBitmap(source);
  try {
    const scale = Math.min(
      1,
      MAX_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));

    const context = canvas.getContext("2d");
    if (!context) throw new Error("No se pudo preparar la imagen.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const webp = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error("No se pudo convertir la imagen a WebP."));
          } else if (blob.type !== "image/webp") {
            reject(new Error("Este navegador no admite la conversión a WebP."));
          } else {
            resolve(blob);
          }
        },
        "image/webp",
        0.82,
      );
    });

    const name = source.name.replace(/\.[^.]+$/, "") || "producto";
    return new File([webp], `${name}.webp`, {
      type: "image/webp",
      lastModified: Date.now(),
    });
  } finally {
    bitmap.close();
  }
}
