/**
 * Luxury Sport · Google Apps Script
 * -----------------------------------------------------------------------------
 * Este archivo debe pegarse en la pestaña de código de tu hoja de cálculo de
 * Google Sheets (Extensiones → Apps Script). Luego se publica como aplicación
 * web (Implementar → Nueva implementación → Aplicación web) con:
 *   - Ejecutar como: Yo
 *   - Quién tiene acceso: Cualquier persona
 * y se copia la URL resultante en la variable NEXT_PUBLIC_GOOGLE_SHEETS_URL.
 *
 * La web usa esa misma URL para:
 *   - GET  (doGet)  → leer el catálogo desde la pestaña "Catalogo".
 *   - POST (doPost) → registrar cada pedido en la pestaña "Pedidos".
 *
 * -----------------------------------------------------------------------------
 * ESTRUCTURA EXACTA DE LAS PESTAÑAS (la fila 1 son los encabezados):
 *
 * Pestaña "Catalogo":
 *   id | equipo | jugador | tipo | precio | imagen | Tallas_Disponibles
 *
 *   - id: identificador único de la camiseta (ej. barcelona-local-messi).
 *   - equipo: nombre del equipo (ej. Barcelona). Se usa para la categoría.
 *   - jugador: nombre del jugador, o vacío si es camiseta genérica del club.
 *   - tipo: local / visitante / alternativa (puede quedar vacío).
 *   - precio: número (ej. 20).
 *   - imagen: URL directa a la foto (puede ser una URL pública de Drive/CDN).
 *   - Tallas_Disponibles: tallas con stock separadas por coma (ej. "S, M, L").
 *     Si se deja vacía, el producto se marca como NO disponible.
 *
 * Pestaña "Pedidos":
 *   Fecha | Cliente | Tipo | Direccion | Items | Total
 *
 *   - Fecha: marca de tiempo automática.
 *   - Cliente: nombre del cliente.
 *   - Tipo: Delivery / Retiro / Envío nacional.
 *   - Direccion: dirección de entrega (vacía si no aplica).
 *   - Items: resumen de los ítems del carrito.
 *   - Total: monto total del pedido.
 * -----------------------------------------------------------------------------
 */

const CATALOGO_SHEET = "Catalogo";
const PEDIDOS_SHEET = "Pedidos";

const CATALOGO_HEADERS = [
  "id",
  "equipo",
  "jugador",
  "tipo",
  "precio",
  "imagen",
  "Tallas_Disponibles",
];

const PEDIDOS_HEADERS = ["Fecha", "Cliente", "Tipo", "Direccion", "Items", "Total"];

const DEFAULT_TALLAS = ["S", "M", "L", "XL"];

/**
 * Devuelve una respuesta JSON con CORS habilitado para que la web pueda leerla.
 */
function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * Construye el nombre legible de un producto a partir de equipo/jugador/tipo.
 */
function buildNombre_(equipo, jugador, tipo) {
  var parts = [];
  if (jugador) parts.push(jugador);
  if (equipo) parts.push(equipo);
  if (tipo) parts.push(tipo);
  return parts.join(" - ");
}

/**
 * Normaliza el texto de tallas disponibles: "S, M, L" -> ["S", "M", "L"].
 */
function parseTallas_(raw) {
  if (raw === null || raw === undefined) return [];
  return String(raw)
    .split(/[,;/\s]+/)
    .map(function (talla) {
      return talla.trim().toUpperCase();
    })
    .filter(function (talla) {
      return talla.length > 0;
    });
}

/**
 * GET: lee la pestaña Catalogo y devuelve { ok: true, products: [...] }.
 */
function doGet(e) {
  try {
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = spreadsheet.getSheetByName(CATALOGO_SHEET);
    if (!sheet) {
      return jsonResponse_({ ok: false, error: "No se encontró la pestaña Catalogo." });
    }

    const values = sheet.getDataRange().getValues();
    if (values.length < 2) {
      return jsonResponse_({ ok: true, products: [] });
    }

    const headers = values[0].map(function (header) {
      return String(header).trim();
    });
    const col = {};
    headers.forEach(function (header, index) {
      col[header] = index;
    });

    const products = [];
    for (var rowIndex = 1; rowIndex < values.length; rowIndex++) {
      const row = values[rowIndex];
      const get = function (name) {
        const index = col[name];
        return index === undefined ? "" : row[index];
      };

      const id = String(get("id")).trim();
      const equipo = String(get("equipo")).trim();
      const imagen = String(get("imagen")).trim();

      // Se omiten filas totalmente vacías.
      if (!id && !equipo && !imagen) continue;

      const jugador = String(get("jugador")).trim();
      const tipo = String(get("tipo")).trim();
      const precio = Number(get("precio")) || 0;
      const tallasDisponibles = parseTallas_(get("Tallas_Disponibles"));
      const nombre = buildNombre_(equipo, jugador, tipo);

      products.push({
        id: id || equipo + "-" + rowIndex,
        nombre: nombre,
        equipo: equipo,
        jugador: jugador,
        tipo: tipo,
        precio: precio,
        imagen: imagen,
        tallas: DEFAULT_TALLAS.slice(),
        tallasDisponibles: tallasDisponibles,
        disponible: tallasDisponibles.length > 0,
      });
    }

    return jsonResponse_({ ok: true, products: products });
  } catch (error) {
    return jsonResponse_({ ok: false, error: String(error) });
  }
}

/**
 * POST: recibe el JSON del pedido desde la web y agrega una fila en "Pedidos".
 * La estructura recibida es la que envía handleOrderSubmit en ProductCatalog:
 *   { clientName, orderType, address, items: CartItem[], total }
 */
function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = spreadsheet.getSheetByName(PEDIDOS_SHEET);

    if (!sheet) {
      sheet = spreadsheet.insertSheet(PEDIDOS_SHEET);
      sheet.appendRow(PEDIDOS_HEADERS);
    }

    const items = Array.isArray(body.items) ? body.items : [];
    const itemsText = items
      .map(function (item) {
        return (
          item.quantity +
          "x " +
          item.name +
          " (" +
          item.team +
          ") - Talla " +
          item.size
        );
      })
      .join(" | ");

    sheet.appendRow([
      new Date(),
      body.clientName || "",
      body.orderType || "",
      body.address || "",
      itemsText,
      body.total || 0,
    ]);

    return jsonResponse_({ ok: true });
  } catch (error) {
    return jsonResponse_({ ok: false, error: String(error) });
  }
}