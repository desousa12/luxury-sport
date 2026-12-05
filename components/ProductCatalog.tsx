"use client";

import { useEffect, useMemo, useState } from "react";

import type {
  CartItem,
  OrderType,
  Product,
  ProductGroup,
  ProductPayload,
  TeamCategory,
} from "../types/menu";
import {
  createAvailabilityConsultLink,
  createWhatsAppOrderLink,
} from "../utils/whatsapp";
import { CartDrawer } from "./CartDrawer";
import { CategoryTabs } from "./CategoryTabs";
import { Header } from "./Header";
import { ProductModal } from "./ProductModal";
import { ProductGroupCard } from "./ProductGroupCard";
import { ProductGroupModal } from "./ProductGroupModal";
import { SearchBar } from "./SearchBar";

const GOOGLE_SHEETS_URL = process.env.NEXT_PUBLIC_GOOGLE_SHEETS_URL;
const DEFAULT_TALLAS = ["S", "M", "L", "XL"];

type CatalogErrorKind =
  | "not-configured"
  | "empty"
  | "http"
  | "network"
  | "parse";

type CatalogError = {
  kind: CatalogErrorKind;
  message: string;
};

const parseTallasDisponibles = (raw: unknown): string[] => {
  if (Array.isArray(raw)) {
    return raw
      .map((talla) => String(talla).trim().toUpperCase())
      .filter(Boolean);
  }
  if (typeof raw !== "string") return [];
  return raw
    .split(/[,;/]+/)
    .map((talla) => talla.trim().toUpperCase())
    .filter(Boolean);
};

const buildNombre = ({
  equipo,
  jugador,
  tipo,
}: {
  equipo: string;
  jugador?: string;
  tipo?: string;
}): string => {
  const parts: string[] = [];
  if (jugador) parts.push(jugador);
  if (equipo) parts.push(equipo);
  if (tipo) parts.push(tipo);
  return parts.join(" - ");
};

const normalizeProductRow = (row: Record<string, unknown>, index: number): Product => {
  const equipo = String(row.equipo ?? "").trim();
  const jugador = String(row.jugador ?? "").trim();
  const tipo = String(row.tipo ?? "").trim();
  const precio = Number(row.precio ?? 0) || 0;
  const imagen = String(row.imagen ?? "").trim();
  const id = String(row.id ?? "").trim() || `${equipo}-${index}`;
  const tallasDisponibles = parseTallasDisponibles(
    row.tallasDisponibles ?? row.Tallas_Disponibles ?? row.tallas_disponibles,
  );
  const nombre =
    String(row.nombre ?? "").trim() || buildNombre({ equipo, jugador, tipo });

  return {
    id,
    nombre,
    equipo,
    jugador: jugador || undefined,
    tipo: tipo || undefined,
    precio,
    imagen,
    tallas: [...DEFAULT_TALLAS],
    tallasDisponibles,
    disponible: tallasDisponibles.length > 0,
  };
};

export function ProductCatalog() {
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [catalogError, setCatalogError] = useState<CatalogError | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<ProductGroup | null>(null);
  const [editingCartItemId, setEditingCartItemId] = useState<string | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [sheetStatus, setSheetStatus] = useState<"idle" | "sending" | "sent" | "error" | "not-configured">("idle");
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setCatalogError(null);

    if (!GOOGLE_SHEETS_URL) {
      console.warn(
        "[LuxurySport] NEXT_PUBLIC_GOOGLE_SHEETS_URL no está configurada. El catálogo no puede cargarse.",
      );
      setProducts([]);
      setCatalogError({
        kind: "not-configured",
        message:
          "Catálogo no configurado: falta la variable NEXT_PUBLIC_GOOGLE_SHEETS_URL.",
      });
      setIsLoadingProducts(false);
      return;
    }

    setIsLoadingProducts(true);
    fetch(GOOGLE_SHEETS_URL, { method: "GET" })
      .then(async (response) => {
        if (!response.ok) {
          const detail = await response.text().catch(() => "");
          console.error(
            `[LuxurySport] GET al catálogo respondió HTTP ${response.status}.`,
            detail,
          );
          throw new Error(`http-${response.status}`);
        }
        const contentType = response.headers.get("content-type") ?? "";
        if (!contentType.includes("application/json")) {
          console.error(
            "[LuxurySport] La respuesta no es JSON. ¿La web app de Apps Script está publicada y accesible?",
            contentType,
          );
          throw new Error("parse");
        }
        return response.json() as Promise<{
          ok?: boolean;
          products?: Record<string, unknown>[];
        }>;
      })
      .then((data) => {
        if (cancelled) return;

        if (!data || data.ok !== true) {
          console.error(
            "[LuxurySport] Respuesta del catálogo sin ok:true.",
            data,
          );
          setProducts([]);
          setCatalogError({
            kind: "empty",
            message:
              "Google Sheets respondió sin un catálogo válido (ok=false). Revisa la pestaña Catalogo y el doGet.",
          });
          setIsLoadingProducts(false);
          return;
        }

        if (!Array.isArray(data.products) || data.products.length === 0) {
          console.warn(
            "[LuxurySport] El catálogo llegó vacío desde Google Sheets.",
            data,
          );
          setProducts([]);
          setCatalogError({
            kind: "empty",
            message:
              "El catálogo de Google Sheets está vacío. Agrega filas en la pestaña Catalogo.",
          });
          setIsLoadingProducts(false);
          return;
        }

        setProducts(data.products.map(normalizeProductRow));
        setCatalogError(null);
        setIsLoadingProducts(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error(
          "[LuxurySport] No se pudo cargar el catálogo desde Google Sheets.",
          error,
        );
        setProducts([]);
        setCatalogError({
          kind: "network",
          message:
            "No se pudo cargar el catálogo desde Google Sheets. Revisa la URL, la publicación de la web app y tu conexión.",
        });
        setIsLoadingProducts(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const teamCategories = useMemo<TeamCategory[]>(() => {
    const uniqueTeams = Array.from(
      new Set(products.map((product) => product.equipo).filter(Boolean)),
    );
    return [
      { id: "all", name: "Todos" },
      ...uniqueTeams.map((equipo) => ({ id: equipo, name: equipo })),
    ];
  }, [products]);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("luxury-sport-theme");
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    setIsDark(savedTheme ? savedTheme === "dark" : prefersDark);
  }, []);

  useEffect(() => {
    document.documentElement.style.colorScheme = isDark ? "dark" : "light";
  }, [isDark]);

  const toggleTheme = () => {
    setIsDark((current) => {
      const next = !current;
      window.localStorage.setItem("luxury-sport-theme", next ? "dark" : "light");
      return next;
    });
  };

  const productGroups = useMemo<ProductGroup[]>(() => {
    const grouped = new Map<string, Product[]>();
    products.forEach((product) => {
      const key = `${product.equipo}|||${product.tipo ?? ""}`;
      const bucket = grouped.get(key);
      if (bucket) {
        bucket.push(product);
      } else {
        grouped.set(key, [product]);
      }
    });

    return Array.from(grouped.entries()).map(([key, items]) => {
      const first = items[0];
      const disponible = items.some((item) => item.disponible);
      const cover = items.find((item) => item.disponible) ?? first;
      return {
        key,
        equipo: first.equipo,
        tipo: first.tipo,
        products: items,
        coverImage: cover.imagen,
        images: items.map((item) => item.imagen),
        disponible,
      };
    });
  }, [products]);

  const filteredGroups = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = productGroups.filter((group) => {
      const matchesCategory =
        selectedCategory === "all" || group.equipo === selectedCategory;
      const matchesSearch =
        !query ||
        group.equipo.toLowerCase().includes(query) ||
        group.products.some(
          (product) =>
            product.nombre.toLowerCase().includes(query) ||
            (product.jugador?.toLowerCase().includes(query) ?? false),
        );
      return matchesCategory && matchesSearch;
    });

    return [...filtered].sort(
      (a, b) => Number(b.disponible) - Number(a.disponible),
    );
  }, [productGroups, searchQuery, selectedCategory]);

  const totalItems = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart],
  );

  const addProductToCart = (payload: ProductPayload) => {
    const newItem: CartItem = {
      id: `${payload.productId}-${Date.now()}`,
      productId: payload.productId,
      name: payload.name,
      team: payload.team,
      price: payload.price,
      quantity: payload.quantity,
      size: payload.size,
      image: payload.image,
    };

    setCart((previousCart) => {
      const existingItemIndex = previousCart.findIndex(
        (item) =>
          item.productId === payload.productId &&
          item.size === payload.size,
      );

      if (existingItemIndex === -1) return [...previousCart, newItem];

      return previousCart.map((item, index) =>
        index === existingItemIndex
          ? {
              ...item,
              quantity: item.quantity + payload.quantity,
            }
          : item,
      );
    });
  };

  const handleOpenGroup = (group: ProductGroup) => {
    setEditingCartItemId(null);
    setSelectedGroup(group);
  };

  const handleGroupConfirm = (payload: ProductPayload) => {
    addProductToCart(payload);
    setSelectedGroup(null);
  };

  const handleConsultGroup = (group: ProductGroup) => {
    const link = createAvailabilityConsultLink({
      equipo: group.equipo,
      tipo: group.tipo,
      precio: group.products[0]?.precio,
    });
    window.open(link, "_blank", "noopener,noreferrer");
  };

  const handleConfirmProductModal = (payload: ProductPayload) => {
    if (editingCartItemId) {
      setCart((previousCart) =>
        previousCart.map((item) =>
          item.id === editingCartItemId
            ? {
                ...item,
                name: payload.name,
                team: payload.team,
                price: payload.price,
                quantity: payload.quantity,
                image: payload.image,
                size: payload.size,
              }
            : item,
        ),
      );
      setEditingCartItemId(null);
      setSelectedProduct(null);
      setIsCartOpen(true);
      return;
    }

    addProductToCart(payload);
    setSelectedProduct(null);
  };

  const handleEditCartItem = (item: CartItem) => {
    const product = products.find((candidate) => candidate.id === item.productId);
    if (!product) return;

    setEditingCartItemId(item.id);
    setSelectedProduct(product);
    setIsCartOpen(false);
  };

  const handleCloseProductModal = () => {
    const returnToCart = Boolean(editingCartItemId);
    setSelectedProduct(null);
    setEditingCartItemId(null);
    setIsCartOpen(returnToCart);
  };

  const handleIncrement = (itemId: string) => {
    setCart((prev) =>
      prev.map((item) =>
        item.id === itemId ? { ...item, quantity: item.quantity + 1 } : item,
      ),
    );
  };

  const handleDecrement = (itemId: string) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.id === itemId ? { ...item, quantity: item.quantity - 1 } : item,
        )
        .filter((item) => item.quantity > 0),
    );
  };

  const handleRemove = (itemId: string) => {
    setCart((prev) => prev.filter((item) => item.id !== itemId));
  };

  const handleOrderSubmit = async (order: {
    customerName: string;
    orderType: OrderType;
    deliveryAddress?: string;
  }) => {
    if (cart.length === 0) return;

    const link = createWhatsAppOrderLink({ cart, ...order });
    const total = cart.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    );
    const orderPayload = {
      clientName: order.customerName,
      orderType: order.orderType,
      address: order.deliveryAddress ?? "",
      items: cart,
      total,
    };

    if (GOOGLE_SHEETS_URL) {
      setSheetStatus("sending");
      try {
        await fetch(GOOGLE_SHEETS_URL, {
          method: "POST",
          mode: "no-cors",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify(orderPayload),
        });
        setSheetStatus("sent");
      } catch (error: unknown) {
        console.error("No se pudo registrar el pedido en Google Sheets.", error);
        setSheetStatus("error");
      }
    } else {
      setSheetStatus("not-configured");
    }

    window.open(link, "_blank", "noopener,noreferrer");
  };

  return (
    <div className={isDark ? "menu-app menu-app--dark" : "menu-app"}>
      <div className="menu-shell">
        <Header
          totalItems={totalItems}
          onOpenCart={() => setIsCartOpen(true)}
        />

        <main className="catalog-view">
          <SearchBar
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Buscar equipo o camiseta..."
          />
          <CategoryTabs
            categories={teamCategories}
            selectedCategory={selectedCategory}
            onSelect={setSelectedCategory}
          />
          {isLoadingProducts ? (
            <div
              className="catalog-loading"
              role="status"
              aria-live="polite"
            >
              Cargando catálogo desde Google Sheets...
            </div>
          ) : null}
          {!isLoadingProducts && catalogError ? (
            <div className="catalog-error" role="alert">
              <strong>No se pudo cargar el catálogo.</strong>
              <p>{catalogError.message}</p>
            </div>
          ) : null}
          <section className="product-grid" aria-live="polite">
            {filteredGroups.map((group) => (
              <ProductGroupCard
                key={group.key}
                group={group}
                onOpen={handleOpenGroup}
                onConsult={handleConsultGroup}
              />
            ))}
          </section>
          {!isLoadingProducts && !catalogError && filteredGroups.length === 0 ? (
            <div className="empty-category">
              No encontramos camisetas con esa búsqueda.
            </div>
          ) : null}
        </main>
      </div>

      <button
        type="button"
        className="theme-toggle"
        onClick={toggleTheme}
        aria-label={isDark ? "Activar modo claro" : "Activar modo oscuro"}
        aria-pressed={isDark}
      >
        {isDark ? (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="4" fill="currentColor" />
            <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M19.07 4.93l-1.41 1.41M6.34 17.66l-1.41 1.41" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 15.2A8.5 8.5 0 0 1 8.8 4a8.5 8.5 0 1 0 11.2 11.2Z" fill="currentColor" />
          </svg>
        )}
      </button>

      {selectedProduct ? (
        <ProductModal
          key={`${selectedProduct.id}-${editingCartItemId ?? "new"}`}
          product={selectedProduct}
          initialCartItem={
            editingCartItemId
              ? cart.find((item) => item.id === editingCartItemId)
              : undefined
          }
          onClose={handleCloseProductModal}
          onConfirm={handleConfirmProductModal}
        />
      ) : null}

      {selectedGroup ? (
        <ProductGroupModal
          key={selectedGroup.key}
          group={selectedGroup}
          onClose={() => setSelectedGroup(null)}
          onConfirm={handleGroupConfirm}
        />
      ) : null}

      <CartDrawer
        cart={cart}
        isCartOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        onIncrement={handleIncrement}
        onDecrement={handleDecrement}
        onRemove={handleRemove}
        onEdit={handleEditCartItem}
        onSubmitOrder={handleOrderSubmit}
        sheetStatus={sheetStatus}
      />
    </div>
  );
}
