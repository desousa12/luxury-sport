import type { CartItem, OrderType } from "../types/menu";

export const WHATSAPP_PHONE_NUMBER =
  process.env.NEXT_PUBLIC_WHATSAPP_PHONE_NUMBER ?? "584149574838";

export const formatCurrency = (
  value: number,
  currencyCode = "USD",
  locale = "en-US",
) =>
  new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currencyCode,
    maximumFractionDigits: 0,
  }).format(value);

export const createWhatsAppOrderLink = ({
  phoneNumber = WHATSAPP_PHONE_NUMBER,
  currencyCode = "USD",
  currencyLocale = "en-US",
  cart,
  customerName,
  orderType,
  deliveryAddress,
}: {
  phoneNumber?: string;
  currencyCode?: string;
  currencyLocale?: string;
  cart: CartItem[];
  customerName: string;
  orderType: OrderType;
  deliveryAddress?: string;
}) => {
  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const normalizedName = customerName.trim();
  const normalizedAddress = deliveryAddress?.trim();

  if (!normalizedName) {
    throw new Error("Se requiere el nombre del cliente para crear el pedido.");
  }

  const lines = [
    `Hola, soy ${normalizedName} y quiero realizar el siguiente pedido de camisetas:`,
    "",
    `📦 *Entrega: ${orderType === "Delivery" ? "Delivery" : orderType}*`,
    ...(orderType === "Delivery"
      ? [
          `🏠 Dirección: ${
            normalizedAddress ||
            "Se enviará ubicación por chat de WhatsApp"
          }`,
        ]
      : []),
    "",
    ...cart.map((item) => {
      return `• ${item.quantity}x ${item.name} (${item.team}) - Talla ${item.size} - ${formatCurrency(item.price * item.quantity, currencyCode, currencyLocale)}`;
    }),
    "",
    `💳 Total: ${formatCurrency(total, currencyCode, currencyLocale)}`,
  ];

  const message = lines.join("\n");
  const normalizedPhone = phoneNumber.replace(/\D/g, "");
  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
};

export const createAvailabilityConsultLink = ({
  phoneNumber = WHATSAPP_PHONE_NUMBER,
  currencyCode = "USD",
  currencyLocale = "en-US",
  equipo,
  jugador,
  tipo,
  talla,
  precio,
}: {
  phoneNumber?: string;
  currencyCode?: string;
  currencyLocale?: string;
  equipo: string;
  jugador?: string;
  tipo?: string;
  talla?: string;
  precio?: number;
}) => {
  const lines = [
    "Hola, quiero consultar la disponibilidad de esta camiseta:",
    "",
    `• Equipo: ${equipo}`,
    ...(tipo ? [`• Modelo: ${tipo}`] : []),
    ...(jugador ? [`• Jugador: ${jugador}`] : []),
    ...(talla ? [`• Talla consultada: ${talla}`] : []),
    ...(precio
      ? [
          `• Precio de referencia: ${formatCurrency(precio, currencyCode, currencyLocale)}`,
        ]
      : []),
    "",
    "¿Está disponible? Quedo atento.",
  ];

  const message = lines.join("\n");
  const normalizedPhone = phoneNumber.replace(/\D/g, "");
  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
};
