"use client";

import type { ProductGroup } from "../types/menu";
import { formatCurrency } from "../utils/whatsapp";

type ProductGroupCardProps = {
  group: ProductGroup;
  onOpen: (group: ProductGroup) => void;
  onConsult: (group: ProductGroup) => void;
  currencyCode: string;
  currencyLocale: string;
};

const handleImageError = (event: React.SyntheticEvent<HTMLImageElement>) => {
  const target = event.currentTarget;
  if (!target.src.endsWith("/images/luxurysport-logo.jpg")) {
    target.src = "/images/luxurysport-logo.jpg";
  }
};

export function ProductGroupCard({
  group,
  onOpen,
  onConsult,
  currencyCode,
  currencyLocale,
}: ProductGroupCardProps) {
  const price = group.products[0]?.precio ?? 0;
  const label = group.tipo ? `${group.equipo} · ${group.tipo}` : group.equipo;
  const count = group.products.length;

  return (
    <article className="product-card product-group-card">
      <button
        type="button"
        className="product-card__hit-target"
        aria-label={`Ver ${label}`}
        onClick={() => onOpen(group)}
      />
      <div className="product-card__image-wrap">
        <img
          src={group.coverImage}
          alt={label}
          className="product-card__image"
          loading="lazy"
          onError={handleImageError}
        />
        {count > 1 ? (
          <span className="product-group-card__badge">{count} modelos</span>
        ) : null}
      </div>
      <div className="product-card__body">
        <div className="product-card__details">
          <h3>{label}</h3>
          <p>
            {group.disponible
              ? "Selecciona jugador y talla"
              : "Sin stock por ahora"}
          </p>
        </div>
        <span className="product-card__price">
          {formatCurrency(price, currencyCode, currencyLocale)}
        </span>
        {group.disponible ? (
          <button
            type="button"
            className="product-group-card__action product-group-card__action--add"
            aria-label="Ver tallas y seleccionar jugador"
            onClick={(event) => {
              event.stopPropagation();
              onOpen(group);
            }}
          >
            +
          </button>
        ) : (
          <button
            type="button"
            className="product-group-card__action product-group-card__action--consult"
            aria-label="Consultar disponibilidad por WhatsApp"
            onClick={(event) => {
              event.stopPropagation();
              onConsult(group);
            }}
          >
            <img
              src="/images/logo-whatsapp.svg"
              alt="WhatsApp"
              aria-hidden="true"
              className="product-group-card__action-icon"
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
            />
          </button>
        )}
      </div>
    </article>
  );
}
