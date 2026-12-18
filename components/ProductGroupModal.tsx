"use client";

import { useEffect, useRef, useState } from "react";

import type { Product, ProductGroup, ProductPayload } from "../types/menu";
import {
  createAvailabilityConsultLink,
  formatCurrency,
} from "../utils/whatsapp";

type ProductGroupModalProps = {
  group: ProductGroup;
  onClose: () => void;
  onConfirm: (payload: ProductPayload) => void;
  phoneNumber: string;
  currencyCode: string;
  currencyLocale: string;
};

const handleImageError = (event: React.SyntheticEvent<HTMLImageElement>) => {
  const target = event.currentTarget;
  if (!target.src.endsWith("/images/luxurysport-logo.jpg")) {
    target.src = "/images/luxurysport-logo.jpg";
  }
};

const playerLabel = (product: Product) => product.jugador ?? "Club / Sin jugador";

export function ProductGroupModal({
  group,
  onClose,
  onConfirm,
  phoneNumber,
  currencyCode,
  currencyLocale,
}: ProductGroupModalProps) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedSize, setSelectedSize] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [isClosing, setIsClosing] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  const images = group.images.length > 0 ? group.images : [group.coverImage];
  const selectedProduct =
    group.products.find((product) => product.id === selectedProductId) ?? null;
  const price = selectedProduct?.precio ?? group.products[0]?.precio ?? 0;
  const label = group.tipo ? `${group.equipo} · ${group.tipo}` : group.equipo;

  // Detectar si es categoría Urbano
  const isUrbanGroup = group.equipo
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") === "urbano";

  const selectedSizeAvailable =
    Boolean(selectedProduct?.disponible && selectedSize) &&
    Boolean(selectedProduct?.tallasDisponibles.includes(selectedSize));

  const canConfirm =
    Boolean(selectedProduct) &&
    selectedSizeAvailable &&
    quantity > 0;

  const productHasNoStock = selectedProduct
    ? !selectedProduct.disponible
    : !group.disponible;

  const closeModal = () => {
    if (closeTimerRef.current !== null) return;
    setIsClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      onClose();
      closeTimerRef.current = null;
    }, 200);
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeModal();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(
    () => () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    },
    [],
  );

  const goToPhoto = (nextIndex: number) => {
    const total = images.length;
    setPhotoIndex(((nextIndex % total) + total) % total);
  };

  const openConsult = (talla?: string) => {
    const link = createAvailabilityConsultLink({
      phoneNumber,
      currencyCode,
      currencyLocale,
      equipo: group.equipo,
      tipo: group.tipo,
      jugador: selectedProduct?.jugador,
      talla,
      precio: price,
    });
    window.open(link, "_blank", "noopener,noreferrer");
  };

  const confirmProduct = () => {
    if (!canConfirm || !selectedProduct || closeTimerRef.current !== null) return;
    setIsClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      onConfirm({
        productId: selectedProduct.id,
        name: selectedProduct.nombre,
        team: selectedProduct.equipo,
        price: selectedProduct.precio,
        image: selectedProduct.imagen,
        quantity,
        size: selectedSize,
      });
      closeTimerRef.current = null;
    }, 200);
  };

  return (
    <div
      className="product-modal-backdrop"
      data-closing={isClosing}
      onClick={(event) => {
        if (event.target === event.currentTarget) closeModal();
      }}
    >
      <div
        className={`product-modal product-group-modal${isClosing ? " product-modal--closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-group-modal-title"
      >
        <div className="product-modal__image-wrap">
          <img
            src={images[photoIndex]}
            alt={`${label} - foto ${photoIndex + 1}`}
            className="product-modal__image"
            onError={handleImageError}
          />
          <button
            type="button"
            onClick={closeModal}
            aria-label="Cerrar"
            className="product-modal__close"
          >
            ✕
          </button>
          {images.length > 1 ? (
            <>
              <button
                type="button"
                className="product-group-modal__nav product-group-modal__nav--prev"
                aria-label="Foto anterior"
                onClick={() => goToPhoto(photoIndex - 1)}
              >
                ‹
              </button>
              <button
                type="button"
                className="product-group-modal__nav product-group-modal__nav--next"
                aria-label="Foto siguiente"
                onClick={() => goToPhoto(photoIndex + 1)}
              >
                ›
              </button>
            </>
          ) : null}
        </div>

        {images.length > 1 ? (
          <div className="product-group-modal__thumbs" role="tablist" aria-label="Fotos">
            {images.map((src, index) => (
              <button
                key={`${src}-${index}`}
                type="button"
                role="tab"
                aria-selected={index === photoIndex}
                className={`product-group-modal__thumb${index === photoIndex ? " product-group-modal__thumb--active" : ""}`}
                onClick={() => setPhotoIndex(index)}
              >
                <img src={src} alt="" onError={handleImageError} />
              </button>
            ))}
          </div>
        ) : null}

        <div className="product-modal__content">
          <div>
            <h3 id="product-group-modal-title">{label}</h3>
            <p className="product-modal__description">
              {group.products.length}{" "}
              {group.products.length === 1 ? "camiseta" : "camisetas"} en este grupo
            </p>
            <strong className="product-modal__price">
              {formatCurrency(price, currencyCode, currencyLocale)}
            </strong>
          </div>

          {!isUrbanGroup ? (
            <>
              <fieldset className="product-modal__section">
                <legend>
                  Jugador <span>Obligatorio</span>
                </legend>
                <div className="player-chips">
                  {group.products.map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      className={`player-chip${selectedProductId === product.id ? " player-chip--selected" : ""}`}
                      aria-pressed={selectedProductId === product.id}
                      onClick={() => {
                        setSelectedProductId(product.id);
                        setSelectedSize("");
                      }}
                    >
                      {playerLabel(product)}
                    </button>
                  ))}
                </div>
              </fieldset>
            </>
          ) : (
            // Para productos Urbano, auto-seleccionar el primer producto
            <input
              type="hidden"
              name="selectedProductId"
              value={selectedProductId || group.products[0]?.id || ""}
              onChange={() => {
                if (!selectedProductId && group.products[0]) {
                  setSelectedProductId(group.products[0].id);
                }
              }}
            />
          )}

          {selectedProduct ? (
            <>
              <fieldset className="product-modal__section">
                <legend>
                  Talla <span>Obligatorio</span>
                </legend>
                <div className="product-modal__sizes">
                  {selectedProduct.tallas.map((size) => {
                    const available = selectedProduct.tallasDisponibles
                      .map((talla) => talla.trim().toUpperCase())
                      .includes(size.trim().toUpperCase());
                    return (
                      <label
                        key={size}
                        className={[
                          "product-modal__size",
                          selectedSize === size ? "product-modal__size--selected" : "",
                          !available ? "product-modal__size--unavailable" : "",
                        ].join(" ")}
                      >
                        <input
                          type="radio"
                          name={`size-${selectedProduct.id}`}
                          value={size}
                          checked={selectedSize === size}
                          onChange={() => setSelectedSize(size)}
                        />
                        <span>{size}</span>
                        {!available ? <small>Agotada</small> : null}
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              {selectedSize && !selectedSizeAvailable && !productHasNoStock ? (
                <p className="product-modal__hint">
                  La talla {selectedSize} no está disponible. Puedes consultar por WhatsApp.
                </p>
              ) : null}

              <div className="product-modal__quantity">
                <span>Cantidad</span>
                <div>
                  <button
                    type="button"
                    aria-label="Disminuir cantidad"
                    onClick={() => setQuantity((current) => Math.max(1, current - 1))}
                  >
                    −
                  </button>
                  <output aria-live="polite">{quantity}</output>
                  <button
                    type="button"
                    aria-label="Aumentar cantidad"
                    onClick={() => setQuantity((current) => current + 1)}
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="product-modal__total">
                {!selectedSize && !productHasNoStock ? (
                  <p>Selecciona una talla para continuar.</p>
                ) : null}
                <div className="product-modal__total-line">
                  <span>Total</span>
                  <strong>
                    {formatCurrency(
                      selectedProduct.precio * quantity,
                      currencyCode,
                      currencyLocale,
                    )}
                  </strong>
                </div>
              </div>

              {productHasNoStock ? (
                <button
                  type="button"
                  className="product-group-modal__consult"
                  onClick={() => openConsult(selectedSize || undefined)}
                >
                  <img
                    src="/images/logo-whatsapp.svg"
                    alt="WhatsApp"
                    aria-hidden="true"
                    onError={(event) => {
                      event.currentTarget.style.display = "none";
                    }}
                  />
                  Consultar disponibilidad por WhatsApp
                </button>
              ) : selectedSize && !selectedSizeAvailable ? (
                <button
                  type="button"
                  className="product-group-modal__consult"
                  onClick={() => openConsult(selectedSize)}
                >
                  <img
                    src="/images/logo-whatsapp.svg"
                    alt="WhatsApp"
                    aria-hidden="true"
                    onError={(event) => {
                      event.currentTarget.style.display = "none";
                    }}
                  />
                  Consultar talla {selectedSize} por WhatsApp
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canConfirm}
                  onClick={confirmProduct}
                  className="product-modal__confirm"
                >
                  Agregar al Carrito
                </button>
              )}
            </>
          ) : (
            <p className="product-modal__hint">
              Selecciona un jugador para ver sus tallas y disponibilidad.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
