import type { Product } from "../types/menu";

/**
 * Catálogo vacío por diseño.
 *
 * La fuente de verdad del catálogo es Google Sheets (pestaña "Catalogo") a través
 * de NEXT_PUBLIC_GOOGLE_SHEETS_URL (Google Apps Script doGet). No se mantienen
 * camisetas hardcodeadas en el código.
 */
export const products: Product[] = [];