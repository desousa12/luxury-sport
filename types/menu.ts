export type TeamCategoryId = string;

export type Product = {
  id: string;
  nombre: string;
  equipo: string;
  jugador?: string;
  tipo?: string;
  precio: number;
  imagen: string;
  tallas: string[];
  tallasDisponibles: string[];
  disponible: boolean;
  descripcion?: string;
};

export type TeamCategory = {
  id: TeamCategoryId | "all";
  name: string;
};

export type ProductGroup = {
  key: string;
  equipo: string;
  tipo?: string;
  products: Product[];
  coverImage: string;
  images: string[];
  disponible: boolean;
};

export type CartItem = {
  id: string;
  productId: string;
  name: string;
  team: string;
  price: number;
  quantity: number;
  size: string;
  image: string;
};

export type OrderType = "Delivery" | "Retiro" | "Envío nacional";

export type ProductPayload = {
  productId: string;
  name: string;
  team: string;
  price: number;
  image: string;
  quantity: number;
  size: string;
};