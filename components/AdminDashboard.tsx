"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import type {
  StoreCategory,
  StoreProduct,
  StoreSettings,
} from "../lib/supabase";
import { compressImageToWebp } from "../utils/image-compression";
import { formatCurrency } from "../utils/whatsapp";

type AdminDashboardProps = {
  initialCategories: StoreCategory[];
  initialProducts: StoreProduct[];
  initialSettings: StoreSettings;
};

type ProductForm = {
  id?: string;
  nombre: string;
  category_id: string;
  sort_order: string;
  jugador: string;
  tipo: string;
  precio: string;
  imagen: string;
  tallas: string;
  tallasDisponibles: string;
  disponible: boolean;
  is_active: boolean;
  descripcion: string;
};

type AdminTab = "products" | "categories" | "settings";

const emptyProductForm: ProductForm = {
  nombre: "",
  category_id: "",
  sort_order: "1",
  jugador: "",
  tipo: "",
  precio: "",
  imagen: "",
  tallas: "S, M, L, XL",
  tallasDisponibles: "",
  disponible: true,
  is_active: true,
  descripcion: "",
};

const emptyCategoryForm = {
  id: "",
  name: "",
  display_order: "1",
  is_active: true,
  is_featured: false,
};

async function requestApi<T>(
  url: string,
  method: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error ?? "No se pudo completar la operación.");
  }
  return data;
}

async function cleanupUploadedImages(objectPaths: string[]) {
  const results = await Promise.allSettled(
    objectPaths.map((objectPath) =>
      requestApi("/api/admin/upload", "DELETE", { objectPath }),
    ),
  );
  if (results.some((result) => result.status === "rejected")) {
    throw new Error("No se pudieron limpiar algunas imágenes temporales.");
  }
}

const splitSizes = (raw: string) =>
  [...new Set(raw.split(/[,;/]+/).map((size) => size.trim().toUpperCase()).filter(Boolean))];

function normalizeCategoryName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase();
}

function isUrbanCategoryName(name: string | undefined): boolean {
  return name ? normalizeCategoryName(name) === "urbano" : false;
}

function productPayload(
  product: StoreProduct,
  options: {
    precio?: number;
    disponible?: boolean;
    tallas?: string[];
    tallasDisponibles?: string[];
  } = {},
) {
  return {
    nombre: product.nombre,
    category_id: product.category_id,
    sort_order: product.sort_order,
    jugador: isUrbanCategoryName(product.equipo) ? "" : product.jugador ?? "",
    tipo: product.tipo ?? "",
    precio: options.precio ?? product.precio,
    imagen: product.imagen,
    tallas: options.tallas ?? product.tallas,
    tallasDisponibles:
      options.tallasDisponibles ?? product.tallasDisponibles,
    disponible: options.disponible ?? product.disponible,
    is_active: product.is_active,
    descripcion: product.descripcion ?? "",
  };
}

export function AdminDashboard({
  initialCategories,
  initialProducts,
  initialSettings,
}: AdminDashboardProps) {
  const router = useRouter();
  const [categories, setCategories] = useState(initialCategories);
  const [products, setProducts] = useState(initialProducts);
  const [settings, setSettings] = useState(initialSettings);
  const [activeTab, setActiveTab] = useState<AdminTab>("products");
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [categoryForm, setCategoryForm] = useState(emptyCategoryForm);
  const [productForm, setProductForm] =
    useState<ProductForm>(emptyProductForm);
  const [originalProductImage, setOriginalProductImage] = useState<string | null>(
    null,
  );
  const [stagedImagePaths, setStagedImagePaths] = useState<string[]>([]);
  const [selectedUploadPath, setSelectedUploadPath] = useState<string | null>(
    null,
  );
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageError, setImageError] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [stockFilter, setStockFilter] = useState<
    "all" | "available" | "sold-out"
  >("all");
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const runMutation = async (operation: () => Promise<void>) => {
    setError("");
    setNotice("");
    setIsSaving(true);
    try {
      await operation();
    } catch (mutationError) {
      setError(
        mutationError instanceof Error
          ? mutationError.message
          : "No se pudo guardar.",
      );
    } finally {
      setIsSaving(false);
    }
  };

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await runMutation(async () => {
      const { settings: updatedSettings } = await requestApi<{
        settings: StoreSettings;
      }>("/api/admin/settings", "PATCH", settings);
      setSettings(updatedSettings);
      setNotice("Configuración guardada.");
    });
  };

  const saveCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await runMutation(async () => {
      const payload = {
        ...categoryForm,
        display_order: Number(categoryForm.display_order) - 1,
      };
      const path = categoryForm.id
        ? `/api/admin/categories/${categoryForm.id}`
        : "/api/admin/categories";
      const { category, orderedCategories } = await requestApi<{
        category: StoreCategory;
        orderedCategories: StoreCategory[];
      }>(
        path,
        categoryForm.id ? "PATCH" : "POST",
        payload,
      );
      setCategories(orderedCategories);
      setProducts((current) =>
        current.map((product) =>
          product.category_id === category.id
            ? { ...product, equipo: category.name }
            : product,
        ),
      );
      setCategoryForm(emptyCategoryForm);
      setIsCategoryModalOpen(false);
      setNotice("Categoría guardada.");
    });
  };

  const openNewCategory = () => {
    setCategoryForm({
      ...emptyCategoryForm,
      display_order: String(categories.length + 1),
    });
    setIsCategoryModalOpen(true);
  };

  const editCategory = (category: StoreCategory) => {
    setCategoryForm({
      id: category.id,
      name: category.name,
      display_order: String(category.display_order + 1),
      is_active: category.is_active,
      is_featured: category.is_featured,
    });
    setIsCategoryModalOpen(true);
  };

  const deleteCategory = async (category: StoreCategory) => {
    const productCount = products.filter(
      (product) => product.category_id === category.id,
    ).length;
    if (productCount > 0) {
      setError(
        `No se puede eliminar “${category.name}”: primero mueve o elimina sus ${productCount} productos asociados.`,
      );
      setNotice("");
      return;
    }
    if (!window.confirm(`¿Eliminar la categoría "${category.name}"?`)) return;
    await runMutation(async () => {
      await requestApi(`/api/admin/categories/${category.id}`, "DELETE");
      setCategories((current) =>
        current.filter((item) => item.id !== category.id),
      );
      setNotice("Categoría eliminada.");
    });
  };

  const openNewProduct = () => {
    setProductForm(emptyProductForm);
    setOriginalProductImage(null);
    setStagedImagePaths([]);
    setSelectedUploadPath(null);
    setImageError("");
    setIsProductModalOpen(true);
  };

  const editProduct = (product: StoreProduct) => {
    if (stagedImagePaths.length > 0) {
      void cleanupUploadedImages(stagedImagePaths).catch((cleanupError) => {
        setError(
          cleanupError instanceof Error
            ? cleanupError.message
            : "No se pudieron limpiar imágenes temporales.",
        );
      });
    }
    setOriginalProductImage(product.imagen);
    setStagedImagePaths([]);
    setSelectedUploadPath(null);
    setImageError("");
    setProductForm({
      id: product.id,
      nombre: product.nombre,
      category_id: product.category_id,
      sort_order: String(product.sort_order + 1),
      jugador: isUrbanCategoryName(product.equipo) ? "" : product.jugador ?? "",
      tipo: product.tipo ?? "",
      precio: String(product.precio),
      imagen: product.imagen,
      tallas: product.tallas.join(", "),
      tallasDisponibles: product.tallasDisponibles.join(", "),
      disponible: product.disponible,
      is_active: product.is_active,
      descripcion: product.descripcion ?? "",
    });
    setIsProductModalOpen(true);
  };

  const cancelProductForm = () => {
    const stagedPaths = stagedImagePaths;
    setProductForm(emptyProductForm);
    setOriginalProductImage(null);
    setStagedImagePaths([]);
    setSelectedUploadPath(null);
    setImageError("");
    setIsProductModalOpen(false);
    if (stagedPaths.length > 0) {
      void cleanupUploadedImages(stagedPaths).catch((cleanupError) => {
        setError(
          cleanupError instanceof Error
            ? cleanupError.message
            : "No se pudieron limpiar imágenes temporales.",
        );
      });
    }
  };

  const uploadProductImage = async (file: File) => {
    setImageError("");
    setIsUploadingImage(true);
    try {
      const compressed = await compressImageToWebp(file);
      const formData = new FormData();
      formData.append("file", compressed, compressed.name);
      const response = await fetch("/api/admin/upload", {
        method: "POST",
        body: formData,
      });
      const result = (await response.json()) as {
        imageUrl?: string;
        objectPath?: string;
        error?: string;
      };
      const { imageUrl, objectPath } = result;
      if (!response.ok || !imageUrl || !objectPath) {
        throw new Error(result.error ?? "No se pudo subir la imagen.");
      }

      setProductForm((current) => ({ ...current, imagen: imageUrl }));
      setSelectedUploadPath(objectPath);
      setStagedImagePaths((current) => [...current, objectPath]);
      setNotice("Imagen WebP lista. Guarda el producto para aplicarla.");
    } catch (uploadError) {
      setImageError(
        uploadError instanceof Error
          ? uploadError.message
          : "No se pudo preparar la imagen.",
      );
    } finally {
      setIsUploadingImage(false);
    }
  };

  const saveProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await runMutation(async () => {
      const selectedCategoryName = categories.find(
        (category) => category.id === productForm.category_id,
      )?.name;
      const payload = {
        ...productForm,
        sort_order: Number(productForm.sort_order) - 1,
        jugador: isUrbanCategoryName(selectedCategoryName)
          ? ""
          : productForm.jugador,
        precio: Number(productForm.precio),
        tallas: splitSizes(productForm.tallas),
        tallasDisponibles: splitSizes(productForm.tallasDisponibles),
      };
      const path = productForm.id
        ? `/api/admin/products/${productForm.id}`
        : "/api/admin/products";
      const { product, orderedProducts } = await requestApi<{
        product: StoreProduct;
        orderedProducts: StoreProduct[];
      }>(
        path,
        productForm.id ? "PATCH" : "POST",
        payload,
      );
      setProducts((current) => {
        const updates = new Map(
          orderedProducts.map((orderedProduct) => [
            orderedProduct.id,
            orderedProduct,
          ]),
        );
        const existingIds = new Set(current.map((item) => item.id));
        return [
          ...current.map((item) => updates.get(item.id) ?? item),
          ...orderedProducts.filter((item) => !existingIds.has(item.id)),
        ];
      });
      const oldImage = originalProductImage;
      const savedUploadPath = selectedUploadPath;
      const stagedPaths = stagedImagePaths;
      setProductForm(emptyProductForm);
      setOriginalProductImage(null);
      setStagedImagePaths([]);
      setSelectedUploadPath(null);
      setIsProductModalOpen(false);
      setNotice("Producto guardado.");

      const cleanup = [
        ...(oldImage && oldImage !== product.imagen
          ? [
              requestApi("/api/admin/upload", "DELETE", {
                imageUrl: oldImage,
              }),
            ]
          : []),
        ...stagedPaths
          .filter((objectPath) => objectPath !== savedUploadPath)
          .map((objectPath) =>
            requestApi("/api/admin/upload", "DELETE", { objectPath }),
          ),
      ];
      const cleanupResults = await Promise.allSettled(cleanup);
      if (cleanupResults.some((result) => result.status === "rejected")) {
        setError(
          "El producto se guardó, pero no se pudieron limpiar todas las imágenes anteriores.",
        );
      }
    });
  };

  const deleteProduct = async (product: StoreProduct) => {
    if (!window.confirm(`¿Eliminar "${product.nombre}"?`)) return;
    await runMutation(async () => {
      await requestApi(`/api/admin/products/${product.id}`, "DELETE");
      setProducts((current) =>
        current.filter((item) => item.id !== product.id),
      );
      setNotice("Producto eliminado.");
      const cleanup = await requestApi<{ deleted: boolean }>(
        "/api/admin/upload",
        "DELETE",
        { imageUrl: product.imagen },
      );
      if (!cleanup.deleted) {
        setNotice(
          "Producto eliminado. La imagen no pertenecía al bucket de esta tienda.",
        );
      }
    });
  };

  const updateProductAvailability = async (product: StoreProduct) => {
    const makeAvailable = !product.disponible;
    const sizes =
      product.tallas.length > 0
        ? product.tallas
        : ["S", "M", "L", "XL"];
    const availableSizes = makeAvailable
      ? product.tallasDisponibles.length > 0
        ? product.tallasDisponibles
        : sizes
      : product.tallasDisponibles;

    await runMutation(async () => {
      const { product: updatedProduct } = await requestApi<{
        product: StoreProduct;
      }>(`/api/admin/products/${product.id}`, "PATCH", {
        ...productPayload(product, {
          disponible: makeAvailable,
          tallas: sizes,
          tallasDisponibles: availableSizes,
        }),
      });
      setProducts((current) =>
        current.map((item) =>
          item.id === updatedProduct.id ? updatedProduct : item,
        ),
      );
      setNotice(
        `${updatedProduct.nombre}: ${
          updatedProduct.disponible ? "disponible" : "agotado"
        }.`,
      );
    });
  };

  const saveQuickPrice = async (product: StoreProduct) => {
    const price = Number(priceDrafts[product.id]);
    if (!Number.isFinite(price) || price < 0) {
      setError("Ingresa un precio válido.");
      return;
    }

    await runMutation(async () => {
      const { product: updatedProduct } = await requestApi<{
        product: StoreProduct;
      }>(`/api/admin/products/${product.id}`, "PATCH", {
        ...productPayload(product, { precio: price }),
      });
      setProducts((current) =>
        current.map((item) =>
          item.id === updatedProduct.id ? updatedProduct : item,
        ),
      );
      setPriceDrafts((current) => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
      setNotice(`Precio de ${updatedProduct.nombre} actualizado.`);
    });
  };

  const logout = async () => {
    await requestApi("/api/admin/logout", "POST");
    router.replace("/admin/login");
    router.refresh();
  };

  const normalizedSearch = productSearch.trim().toLocaleLowerCase();
  const categoryPositions = new Map(
    categories.map((category, index) => [category.id, index]),
  );
  const visibleProducts = products
    .filter((product) => {
      const searchable = [
        product.nombre,
        product.equipo,
        product.jugador ?? "",
        product.tipo ?? "",
      ]
        .join(" ")
        .toLocaleLowerCase();
      const matchesSearch =
        !normalizedSearch || searchable.includes(normalizedSearch);
      const matchesCategory =
        categoryFilter === "all" || product.category_id === categoryFilter;
      const matchesStock =
        stockFilter === "all" ||
        (stockFilter === "available" && product.disponible) ||
        (stockFilter === "sold-out" && !product.disponible);
      return matchesSearch && matchesCategory && matchesStock;
    })
    .sort(
      (a, b) =>
        (categoryPositions.get(a.category_id) ?? Number.MAX_SAFE_INTEGER) -
          (categoryPositions.get(b.category_id) ?? Number.MAX_SAFE_INTEGER) ||
        a.sort_order - b.sort_order,
    );
  const selectedProductCategory = categories.find(
    (category) => category.id === productForm.category_id,
  );
  const isUrbanProduct = isUrbanCategoryName(selectedProductCategory?.name);
  const productPositionCount = products.filter(
    (product) =>
      product.category_id === productForm.category_id &&
      product.id !== productForm.id,
  ).length;

  const selectTab = (tab: AdminTab) => {
    if (isProductModalOpen) cancelProductForm();
    if (isCategoryModalOpen) setIsCategoryModalOpen(false);
    setActiveTab(tab);
    setError("");
    setNotice("");
  };

  const inputClass =
    "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10";
  const buttonClass =
    "inline-flex min-h-10 items-center justify-center rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-50";
  const secondaryButtonClass =
    "inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:cursor-not-allowed disabled:opacity-50";

  const renderModal = (
    title: string,
    content: ReactNode,
    onClose: () => void,
    dismissDisabled = false,
  ) => (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-sm sm:items-center sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !dismissDisabled) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !dismissDisabled) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-modal-title"
        className="max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:max-w-2xl sm:rounded-3xl"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white/95 px-5 py-4 backdrop-blur sm:px-7">
          <h2
            id="admin-modal-title"
            className="text-lg font-bold tracking-tight text-slate-950"
          >
            {title}
          </h2>
          <button
            type="button"
            className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900 disabled:opacity-50"
            aria-label="Cerrar formulario"
            disabled={dismissDisabled}
            onClick={onClose}
          >
            <span aria-hidden="true" className="text-xl leading-none">
              ×
            </span>
          </button>
        </div>
        {content}
      </section>
    </div>
  );

  const productModal = isProductModalOpen
    ? renderModal(
        productForm.id ? "Editar producto" : "Nuevo producto",
        <form className="grid gap-4 p-5 sm:grid-cols-2 sm:p-7" onSubmit={saveProduct}>
          {categories.length === 0 ? (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 sm:col-span-2">
              Crea una categoría antes de agregar productos.
            </p>
          ) : null}
          <label className="text-sm font-semibold text-slate-700">
            Nombre del producto
            <input
              className={inputClass}
              value={productForm.nombre}
              onChange={(event) =>
                setProductForm({ ...productForm, nombre: event.target.value })
              }
              required
            />
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Categoría / equipo
            <select
              className={inputClass}
              value={productForm.category_id}
              onChange={(event) =>
                setProductForm({
                  ...productForm,
                  category_id: event.target.value,
                  sort_order: "1",
                  jugador: isUrbanCategoryName(
                    categories.find(
                      (category) => category.id === event.target.value,
                    )?.name,
                  )
                    ? ""
                    : productForm.jugador,
                })
              }
              required
            >
              <option value="">Selecciona una categoría</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
           {!isUrbanProduct ? (
             <label className="text-sm font-semibold text-slate-700">
               Jugador / variante
               <input
                 className={inputClass}
                 value={productForm.jugador}
                 onChange={(event) =>
                   setProductForm({ ...productForm, jugador: event.target.value })
                 }
               />
             </label>
           ) : (
             <input
               type="hidden"
               name="jugador"
               value=""
             />
           )}
          <label className="text-sm font-semibold text-slate-700">
            Posición en la categoría
            <select
              className={inputClass}
              value={productForm.sort_order}
              onChange={(event) =>
                setProductForm({
                  ...productForm,
                  sort_order: event.target.value,
                })
              }
            >
              {Array.from({ length: productPositionCount + 1 }, (_, index) => (
                <option key={index} value={index + 1}>
                  {index + 1}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Tipo / modelo
            <input
              className={inputClass}
              value={productForm.tipo}
              onChange={(event) =>
                setProductForm({ ...productForm, tipo: event.target.value })
              }
            />
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Precio
            <input
              className={inputClass}
              type="number"
              min="0"
              step="0.01"
              value={productForm.precio}
              onChange={(event) =>
                setProductForm({ ...productForm, precio: event.target.value })
              }
              required
            />
          </label>
          <label className="text-sm font-semibold text-slate-700">
            URL de imagen (opcional)
            <input
              className={inputClass}
              type="text"
              placeholder="Se completa al subir una foto"
              value={productForm.imagen}
              onChange={(event) => {
                setSelectedUploadPath(null);
                setProductForm({
                  ...productForm,
                  imagen: event.target.value,
                });
              }}
            />
          </label>
          <div className="text-sm font-semibold text-slate-700 sm:col-span-2">
            Foto del producto
            <input
              className={`${inputClass} file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2`}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={isUploadingImage || isSaving}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) void uploadProductImage(file);
              }}
            />
            <p className="mt-1 text-xs font-normal text-slate-500">
              JPG, PNG o WebP; se reducirá a 900 px y WebP.
            </p>
            {isUploadingImage ? (
              <p className="mt-1 text-xs font-normal text-slate-600" role="status">
                Comprimiendo y subiendo…
              </p>
            ) : null}
            {imageError ? (
              <p className="mt-1 text-xs font-normal text-red-700" role="alert">
                {imageError}
              </p>
            ) : null}
            {productForm.imagen ? (
              <img
                src={productForm.imagen}
                alt="Vista previa del producto"
                className="mt-3 h-28 w-28 rounded-xl border border-slate-200 bg-slate-100 object-cover"
              />
            ) : null}
          </div>
          <label className="text-sm font-semibold text-slate-700">
            Tallas del producto
            <input
              className={inputClass}
              placeholder="S, M, L, XL"
              value={productForm.tallas}
              onChange={(event) =>
                setProductForm({ ...productForm, tallas: event.target.value })
              }
            />
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Tallas disponibles
            <input
              className={inputClass}
              placeholder="M, L"
              value={productForm.tallasDisponibles}
              onChange={(event) =>
                setProductForm({
                  ...productForm,
                  tallasDisponibles: event.target.value,
                })
              }
            />
          </label>
          <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
            Descripción
            <textarea
              className={inputClass}
              rows={2}
              value={productForm.descripcion}
              onChange={(event) =>
                setProductForm({
                  ...productForm,
                  descripcion: event.target.value,
                })
              }
            />
          </label>
          <label className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm text-slate-700">
            <input
              type="checkbox"
              className="h-4 w-4 accent-slate-950"
              checked={productForm.disponible}
              onChange={(event) =>
                setProductForm({
                  ...productForm,
                  disponible: event.target.checked,
                })
              }
            />
            Disponible para agregar al carrito
          </label>
          <label className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm text-slate-700">
            <input
              type="checkbox"
              className="h-4 w-4 accent-slate-950"
              checked={productForm.is_active}
              onChange={(event) =>
                setProductForm({
                  ...productForm,
                  is_active: event.target.checked,
                })
              }
            />
            Visible en el catálogo
          </label>
          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:col-span-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              className={secondaryButtonClass}
              disabled={isSaving || isUploadingImage}
              onClick={cancelProductForm}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className={buttonClass}
              disabled={isSaving || isUploadingImage || categories.length === 0}
            >
              {isSaving
                ? "Guardando…"
                : productForm.id
                  ? "Guardar producto"
                  : "Crear producto"}
            </button>
          </div>
        </form>,
        cancelProductForm,
        isSaving || isUploadingImage,
      )
    : null;

  const categoryModal = isCategoryModalOpen
    ? renderModal(
        categoryForm.id ? "Editar categoría" : "Nueva categoría",
        <form className="grid gap-4 p-5 sm:p-7" onSubmit={saveCategory}>
          <label className="text-sm font-semibold text-slate-700">
            Nombre
            <input
              className={inputClass}
              value={categoryForm.name}
              onChange={(event) =>
                setCategoryForm({ ...categoryForm, name: event.target.value })
              }
              maxLength={100}
              required
            />
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Posición de aparición
            <input
              className={inputClass}
              type="number"
              min="1"
              step="1"
              required
              value={categoryForm.display_order}
              onChange={(event) =>
                setCategoryForm({
                  ...categoryForm,
                  display_order: event.target.value,
                })
              }
            />
          </label>
          <label className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm text-slate-700">
            <input
              type="checkbox"
              className="h-4 w-4 accent-slate-950"
              checked={categoryForm.is_active}
              onChange={(event) =>
                setCategoryForm({
                  ...categoryForm,
                  is_active: event.target.checked,
                })
              }
            />
            Activa en la tienda
          </label>
          <label className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 text-sm text-slate-700">
            <input
              type="checkbox"
              className="h-4 w-4 accent-slate-950"
              checked={categoryForm.is_featured}
              onChange={(event) =>
                setCategoryForm({
                  ...categoryForm,
                  is_featured: event.target.checked,
                })
              }
            />
            Destacada en portada
          </label>
          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              className={secondaryButtonClass}
              disabled={isSaving}
              onClick={() => setIsCategoryModalOpen(false)}
            >
              Cancelar
            </button>
            <button type="submit" className={buttonClass} disabled={isSaving}>
              {isSaving
                ? "Guardando…"
                : categoryForm.id
                  ? "Guardar categoría"
                  : "Crear categoría"}
            </button>
          </div>
        </form>,
        () => setIsCategoryModalOpen(false),
        isSaving,
      )
    : null;

  const whatsappIsValid = /^\d{8,15}$/.test(settings.whatsapp_number);
  const tabs: { id: AdminTab; label: string; count?: number }[] = [
    { id: "products", label: "Productos", count: products.length },
    { id: "categories", label: "Categorías", count: categories.length },
    { id: "settings", label: "Configuración avanzada" },
  ];

  return (
    <main className="min-h-screen bg-[#f7f7f5] text-slate-950">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 shadow-sm backdrop-blur">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-500">
              Administración
            </p>
            <h1 className="truncate text-base font-extrabold tracking-tight sm:text-lg">
              Luxury Sport
            </h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <a
              className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:px-4 sm:text-sm"
              href="/"
              target="_blank"
              rel="noreferrer"
            >
              Ver tienda <span className="ml-1 hidden sm:inline">↗</span>
            </a>
            <button
              type="button"
              className="min-h-10 rounded-xl px-2 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 sm:px-3 sm:text-sm"
              onClick={logout}
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 pb-12 pt-6 sm:px-6 sm:pt-8 lg:px-8">
        <div className="mb-6 flex flex-col gap-1">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
            Panel de control
          </p>
          <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            Gestiona tu tienda
          </h2>
          <p className="text-sm text-slate-500">
            Productos, categorías y preferencias en un solo lugar.
          </p>
        </div>

        <nav
          aria-label="Secciones de administración"
          className="mb-6 grid grid-cols-3 gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm"
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={isActive ? "page" : undefined}
                disabled={isSaving || isUploadingImage}
                onClick={() => selectTab(tab.id)}
                className={[
                  "flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-center text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 sm:gap-2 sm:px-4 sm:text-sm",
                  isActive
                    ? "bg-slate-950 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-950",
                ].join(" ")}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined ? (
                  <span
                    className={[
                      "rounded-full px-1.5 py-0.5 text-[10px] tabular-nums sm:text-xs",
                      isActive
                        ? "bg-white/15 text-white"
                        : "bg-slate-100 text-slate-500",
                    ].join(" ")}
                  >
                    {tab.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {error ? (
          <p
            className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            role="alert"
          >
            {error}
          </p>
        ) : null}
        {notice ? (
          <p
            className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
            role="status"
          >
            {notice}
          </p>
        ) : null}

        {activeTab === "products" ? (
          <section aria-labelledby="products-heading">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3
                  id="products-heading"
                  className="text-xl font-bold tracking-tight"
                >
                  Productos
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Busca, filtra y actualiza tu catálogo.
                </p>
              </div>
              <button
                type="button"
                className={buttonClass}
                disabled={categories.length === 0 || isSaving}
                onClick={openNewProduct}
              >
                <span aria-hidden="true" className="mr-1 text-lg leading-none">
                  +
                </span>
                Nuevo producto
              </button>
            </div>

            {categories.length === 0 ? (
              <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                Primero crea una categoría para poder agregar productos.
              </p>
            ) : null}

            <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.8fr)]">
                <label className="text-xs font-semibold text-slate-600">
                  Buscar por nombre, equipo o jugador
                  <input
                    className={inputClass}
                    type="search"
                    placeholder="Ej. Barcelona, Messi…"
                    value={productSearch}
                    onChange={(event) => setProductSearch(event.target.value)}
                  />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Categoría
                  <select
                    className={inputClass}
                    value={categoryFilter}
                    onChange={(event) => setCategoryFilter(event.target.value)}
                  >
                    <option value="all">Todas las categorías</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  Disponibilidad
                  <select
                    className={inputClass}
                    value={stockFilter}
                    onChange={(event) =>
                      setStockFilter(
                        event.target.value as
                          | "all"
                          | "available"
                          | "sold-out",
                      )
                    }
                  >
                    <option value="all">Todos los estados</option>
                    <option value="available">Disponible</option>
                    <option value="sold-out">Agotado</option>
                  </select>
                </label>
              </div>
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 sm:px-5">
                <p className="text-sm font-semibold text-slate-800">
                  Catálogo
                </p>
                <p className="text-xs tabular-nums text-slate-500">
                  {visibleProducts.length} de {products.length}
                </p>
              </div>
              <div className="divide-y divide-slate-100">
                {visibleProducts.map((product) => (
                  <article
                    key={product.id}
                    className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {product.imagen ? (
                        <img
                          src={product.imagen}
                          alt=""
                          className="h-14 w-14 shrink-0 rounded-xl border border-slate-100 bg-slate-100 object-cover"
                        />
                      ) : (
                        <div
                          aria-label="Sin imagen"
                          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-xs font-black tracking-widest text-slate-400"
                        >
                          LS
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-slate-950">
                          {product.nombre}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-slate-500">
                          {product.equipo}
                          {product.jugador ? ` · ${product.jugador}` : ""}
                          {product.tipo ? ` · ${product.tipo}` : ""}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold tabular-nums text-slate-800">
                            {formatCurrency(
                              product.precio,
                              settings.currency_code,
                              settings.currency_locale,
                            )}
                          </span>
                          {!product.is_active ? (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              Oculto
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={product.disponible}
                        aria-label={`Cambiar disponibilidad de ${product.nombre}`}
                        disabled={isSaving}
                        onClick={() =>
                          void updateProductAvailability(product)
                        }
                        className={[
                          "inline-flex min-h-9 items-center gap-2 rounded-full border px-3 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-50",
                          product.disponible
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-slate-200 bg-slate-100 text-slate-600",
                        ].join(" ")}
                      >
                        <span
                          aria-hidden="true"
                          className={[
                            "relative h-4 w-7 rounded-full transition",
                            product.disponible
                              ? "bg-emerald-600"
                              : "bg-slate-400",
                          ].join(" ")}
                        >
                          <span
                            className={[
                              "absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition",
                              product.disponible ? "left-3.5" : "left-0.5",
                            ].join(" ")}
                          />
                        </span>
                        {product.disponible ? "Disponible" : "Agotado"}
                      </button>
                      <label className="sr-only" htmlFor={`price-${product.id}`}>
                        Precio de {product.nombre}
                      </label>
                      <input
                        id={`price-${product.id}`}
                        className="h-9 w-24 rounded-lg border border-slate-200 px-2 text-sm tabular-nums outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
                        type="number"
                        min="0"
                        step="0.01"
                        value={priceDrafts[product.id] ?? String(product.precio)}
                        onChange={(event) =>
                          setPriceDrafts((current) => ({
                            ...current,
                            [product.id]: event.target.value,
                          }))
                        }
                      />
                      <button
                        type="button"
                        className={secondaryButtonClass}
                        disabled={
                          isSaving ||
                          Number(priceDrafts[product.id] ?? product.precio) ===
                            product.precio
                        }
                        onClick={() => void saveQuickPrice(product)}
                      >
                        Guardar precio
                      </button>
                      <button
                        type="button"
                        className={secondaryButtonClass}
                        disabled={isSaving}
                        onClick={() => editProduct(product)}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="inline-flex min-h-10 items-center justify-center rounded-xl border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-50"
                        disabled={isSaving}
                        onClick={() => void deleteProduct(product)}
                      >
                        Eliminar
                      </button>
                    </div>
                  </article>
                ))}
                {visibleProducts.length === 0 ? (
                  <p className="px-4 py-12 text-center text-sm text-slate-500">
                    No hay productos que coincidan con los filtros.
                  </p>
                ) : null}
              </div>
            </section>
          </section>
        ) : null}

        {activeTab === "categories" ? (
          <section aria-labelledby="categories-heading">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3
                  id="categories-heading"
                  className="text-xl font-bold tracking-tight"
                >
                  Categorías
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Ordena y administra los grupos de productos.
                </p>
              </div>
              <button
                type="button"
                className={buttonClass}
                disabled={isSaving}
                onClick={openNewCategory}
              >
                <span aria-hidden="true" className="mr-1 text-lg leading-none">
                  +
                </span>
                Nueva categoría
              </button>
            </div>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              {categories.length > 0 ? (
                <ul className="divide-y divide-slate-100">
                  {categories.map((category) => {
                    const productCount = products.filter(
                      (product) => product.category_id === category.id,
                    ).length;
                    return (
                      <li
                        key={category.id}
                        className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-slate-950">
                              {category.name}
                            </p>
                            <span
                              className={[
                                "rounded-full px-2 py-0.5 text-[10px] font-semibold",
                                category.is_active
                                  ? "bg-emerald-50 text-emerald-800"
                                  : "bg-slate-100 text-slate-600",
                              ].join(" ")}
                            >
                              {category.is_active ? "Activa" : "Oculta"}
                            </span>
                            {category.is_featured ? (
                              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                Destacada
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-1 text-xs text-slate-500">
                            {productCount}{" "}
                            {productCount === 1
                              ? "producto asociado"
                              : "productos asociados"}{" "}
                            · Posición {category.display_order + 1}
                          </p>
                          {productCount > 0 ? (
                            <p className="mt-1 text-xs text-slate-500">
                              Para eliminarla, primero mueve o elimina sus
                              productos.
                            </p>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 gap-2">
                          <button
                            type="button"
                            className={secondaryButtonClass}
                            disabled={isSaving}
                            onClick={() => editCategory(category)}
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                            disabled={isSaving || productCount > 0}
                            title={
                              productCount > 0
                                ? "Primero mueve o elimina los productos asociados."
                                : undefined
                            }
                            onClick={() => void deleteCategory(category)}
                          >
                            Eliminar
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="px-4 py-12 text-center text-sm text-slate-500">
                  Aún no hay categorías. Crea la primera para empezar a cargar
                  productos.
                </p>
              )}
            </section>
          </section>
        ) : null}

        {activeTab === "settings" ? (
          <section aria-labelledby="settings-heading">
            <div className="mb-4">
              <h3
                id="settings-heading"
                className="text-xl font-bold tracking-tight"
              >
                Configuración avanzada
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Datos generales, contacto y disponibilidad de la tienda.
              </p>
            </div>
            <form className="grid gap-4 lg:grid-cols-2" onSubmit={saveSettings}>
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <div className="mb-5">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
                    Contacto
                  </p>
                  <h4 className="mt-1 text-lg font-bold">
                    WhatsApp de pedidos
                  </h4>
                </div>
                <label className="text-sm font-semibold text-slate-700">
                  Número internacional
                  <input
                    className={inputClass}
                    inputMode="numeric"
                    autoComplete="tel"
                    placeholder="584149574838"
                    value={settings.whatsapp_number}
                    onChange={(event) =>
                      setSettings({
                        ...settings,
                        whatsapp_number: event.target.value,
                      })
                    }
                    pattern="[0-9]{8,15}"
                    title="Usa de 8 a 15 dígitos, incluido el código de país, sin +, espacios ni guiones."
                    aria-invalid={
                      settings.whatsapp_number.length > 0 && !whatsappIsValid
                    }
                    required
                  />
                </label>
                <p className="mt-2 text-xs leading-5 text-slate-500">
                  Incluye el código de país. Solo dígitos, sin +, espacios ni
                  guiones.
                </p>
                {whatsappIsValid ? (
                  <a
                    className="mt-4 inline-flex text-sm font-semibold text-emerald-800 underline decoration-emerald-300 underline-offset-4 hover:text-emerald-950"
                    href={`https://wa.me/${settings.whatsapp_number}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Vista previa del enlace wa.me ↗
                  </a>
                ) : (
                  <p className="mt-4 text-xs font-medium text-amber-800">
                    Escribe un número válido para mostrar la vista previa.
                  </p>
                )}
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <div className="mb-5">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
                    Operación
                  </p>
                  <h4 className="mt-1 text-lg font-bold">Estado de la tienda</h4>
                </div>
                <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 p-4">
                  <span>
                    <span className="block text-sm font-semibold text-slate-800">
                      {settings.is_open ? "Tienda abierta" : "Pedidos pausados"}
                    </span>
                    <span className="mt-1 block text-xs text-slate-500">
                      {settings.is_open
                        ? "Los clientes pueden realizar pedidos."
                        : "La tienda no acepta pedidos por ahora."}
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className="h-5 w-9 shrink-0 cursor-pointer accent-emerald-700"
                    checked={settings.is_open}
                    onChange={(event) =>
                      setSettings({
                        ...settings,
                        is_open: event.target.checked,
                      })
                    }
                  />
                </label>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 lg:col-span-2">
                <div className="mb-5">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
                    Datos generales
                  </p>
                  <h4 className="mt-1 text-lg font-bold">
                    Nombre y formato de precios
                  </h4>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <label className="text-sm font-semibold text-slate-700 sm:col-span-1">
                    Nombre de la tienda
                    <input
                      className={inputClass}
                      value={settings.store_name}
                      onChange={(event) =>
                        setSettings({
                          ...settings,
                          store_name: event.target.value,
                        })
                      }
                      maxLength={100}
                      required
                    />
                  </label>
                  <label className="text-sm font-semibold text-slate-700">
                    Moneda (ISO)
                    <input
                      className={inputClass}
                      maxLength={3}
                      minLength={3}
                      pattern="[A-Za-z]{3}"
                      placeholder="USD"
                      value={settings.currency_code}
                      onChange={(event) =>
                        setSettings({
                          ...settings,
                          currency_code: event.target.value.toUpperCase(),
                        })
                      }
                      required
                    />
                  </label>
                  <label className="text-sm font-semibold text-slate-700">
                    Formato / región
                    <input
                      className={inputClass}
                      placeholder="en-US"
                      pattern="[a-z]{2,3}(-[A-Z]{2})?"
                      value={settings.currency_locale}
                      onChange={(event) =>
                        setSettings({
                          ...settings,
                          currency_locale: event.target.value,
                        })
                      }
                      required
                    />
                  </label>
                </div>
              </section>

              <div className="flex justify-end lg:col-span-2">
                <button type="submit" className={buttonClass} disabled={isSaving}>
                  {isSaving ? "Guardando cambios…" : "Guardar cambios"}
                </button>
              </div>
            </form>
          </section>
        ) : null}
      </div>

      {productModal}
      {categoryModal}
    </main>
  );
}
