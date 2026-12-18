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
import type {
  StoreCategory,
  StoreProduct,
  StoreSettings,
} from "../lib/supabase";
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

type ProductCatalogProps = {
  initialProducts: StoreProduct[];
  categories: StoreCategory[];
  settings: StoreSettings;
  catalogError?: string;
};

export function ProductCatalog({
  initialProducts,
  categories,
  settings,
  catalogError,
}: ProductCatalogProps) {
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const products: Product[] = initialProducts;
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<ProductGroup | null>(null);
  const [editingCartItemId, setEditingCartItemId] = useState<string | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const teamCategories = useMemo<TeamCategory[]>(
    () => [
      { id: "all", name: "Todos" },
      ...categories.map((category) => ({
        id: category.name,
        name: category.name,
      })),
    ],
    [categories],
  );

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
      // Para productos Urbano, agrupar solo por equipo (sin tipo/jugador)
      const isUrban = product.equipo
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "") === "urbano";
      const key = isUrban
        ? `${product.equipo}|||`
        : `${product.equipo}|||${product.tipo ?? ""}`;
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

    return filtered;
  }, [productGroups, searchQuery, selectedCategory]);

  const totalItems = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart],
  );

  const addProductToCart = (payload: ProductPayload) => {
    const currentProduct = products.find(
      (product) => product.id === payload.productId,
    );
    if (
      !currentProduct?.disponible ||
      !currentProduct.tallasDisponibles.includes(payload.size)
    ) {
      return;
    }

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
      phoneNumber: settings.whatsapp_number,
      currencyCode: settings.currency_code,
      currencyLocale: settings.currency_locale,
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
    if (!settings.is_open) return;

    const link = createWhatsAppOrderLink({
      phoneNumber: settings.whatsapp_number,
      currencyCode: settings.currency_code,
      currencyLocale: settings.currency_locale,
      cart,
      ...order,
    });
    window.open(link, "_blank", "noopener,noreferrer");
  };

  return (
    <div className={isDark ? "menu-app menu-app--dark" : "menu-app"}>
      <div className="menu-shell">
        <Header
          totalItems={totalItems}
          storeName={settings.store_name}
          onOpenCart={() => setIsCartOpen(true)}
        />

        <main className="catalog-view">
          {!settings.is_open ? (
            <div className="catalog-error" role="status">
              La tienda está cerrada temporalmente. Puedes consultar disponibilidad por WhatsApp.
            </div>
          ) : null}
          {catalogError ? (
            <div className="catalog-error" role="alert">
              <strong>No se pudo cargar el catálogo.</strong>
              <p>{catalogError}</p>
            </div>
          ) : null}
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
          <section className="product-grid" aria-live="polite">
            {filteredGroups.map((group) => (
              <ProductGroupCard
                key={group.key}
                group={group}
                onOpen={handleOpenGroup}
                onConsult={handleConsultGroup}
                currencyCode={settings.currency_code}
                currencyLocale={settings.currency_locale}
              />
            ))}
          </section>
          {!catalogError && filteredGroups.length === 0 ? (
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
          currencyCode={settings.currency_code}
          currencyLocale={settings.currency_locale}
        />
      ) : null}

      {selectedGroup ? (
        <ProductGroupModal
          key={selectedGroup.key}
          group={selectedGroup}
          onClose={() => setSelectedGroup(null)}
          onConfirm={handleGroupConfirm}
          phoneNumber={settings.whatsapp_number}
          currencyCode={settings.currency_code}
          currencyLocale={settings.currency_locale}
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
        isStoreOpen={settings.is_open}
        currencyCode={settings.currency_code}
        currencyLocale={settings.currency_locale}
      />
    </div>
  );
}
