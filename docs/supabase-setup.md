# Configuración de Supabase — Luxury Sport

La tienda lee el catálogo desde Supabase en cada solicitud. La clave `SUPABASE_SERVICE_ROLE_KEY` se usa solo en el servidor; nunca la configures con el prefijo `NEXT_PUBLIC_`.

## 1. Crear tablas y bucket de imágenes

1. Crea un proyecto en Supabase.
2. Abre **SQL Editor**, pega el contenido de [`supabase/schema.sql`](../supabase/schema.sql) y ejecútalo. El esquema habilita RLS y aplica políticas por `store_slug`; las consultas de la tienda pasan por el servidor y filtran por el `STORE_SLUG` configurado.
   Si el proyecto ya tenía las tablas, vuelve a ejecutar el esquema actualizado para agregar `products.sort_order` y las funciones transaccionales que mantienen el orden de productos y categorías.
3. El script `npm run migrate:images` crea automáticamente el bucket `product-images` como público cuando no existe. Si prefieres crearlo en Dashboard, ve a **Storage → New bucket**, usa ese nombre, activa **Public bucket** y fija el límite al menos en 4 MB con `image/webp` permitido.
4. No agregues políticas que permitan escribir o borrar a `anon`/`authenticated`: las cargas y eliminaciones pasan por el servidor con `SUPABASE_SERVICE_ROLE_KEY`, y la ruta de cada objeto queda bajo `<STORE_SLUG>/`. Las URL públicas solo conceden lectura de imágenes.

## 2. Variables de entorno

Configura en `.env.local` para desarrollo y en Vercel → **Settings → Environment Variables** para cada entorno:

| Variable | Valor |
| --- | --- |
| `STORE_SLUG` | `luxurysport` |
| `STORE_NAME` | `Luxury Sport` |
| `STORE_CURRENCY_CODE` | `USD` |
| `STORE_CURRENCY_LOCALE` | `en-US` |
| `NEXT_PUBLIC_WHATSAPP_PHONE_NUMBER` | Número inicial internacional, solo dígitos; se usa como respaldo hasta guardar `store_settings`. |
| `SUPABASE_URL` | URL del proyecto Supabase. |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave `service_role` del proyecto. Solo servidor. |
| `SUPABASE_STORAGE_BUCKET` | `product-images` (opcional; este es el valor predeterminado). |
| `ADMIN_MASTER_PASSWORD` | Contraseña privada de al menos 12 caracteres. Nunca se incluye en el cliente. |
| `ADMIN_SESSION_SECRET` | Secreto aleatorio independiente de al menos 32 caracteres recomendado para firmar las sesiones. Si no se define, se deriva de la contraseña maestra. |
| `NEXT_PUBLIC_GOOGLE_SHEETS_URL` | URL actual de Apps Script, necesaria solo para importar el catálogo con el seed. |

No agregues `.env.local` a Git. Después de agregar o modificar variables en Vercel, ejecuta **Redeploy** para que la función de servidor las reciba. Cambiar WhatsApp desde `/admin` no requiere editar variables: el valor guardado en Supabase tiene prioridad.

## 3. Importar categorías y productos existentes

Con las variables anteriores y la URL vigente de Apps Script en `.env.local`, ejecuta:

```sh
npm run seed
```

El seed obtiene las filas actuales de la pestaña `Catalogo`, crea una categoría por equipo y conserva los valores de imagen como URL/ruta. Usa `upsert` por tienda y clave de fila, por lo que puede repetirse sin duplicar registros. No elimina filas existentes si luego desaparecen de Google Sheets; elimina o edita esos productos desde `/admin`.

El número inicial se toma de `NEXT_PUBLIC_WHATSAPP_PHONE_NUMBER` (respaldo actual: `584149574838`). Tras guardar la configuración por primera vez, Supabase es la fuente de verdad.

## 4. Migrar fotos y cargar nuevas

Las 40 imágenes actuales se sustituyen con archivos locales del catálogo, convertidos a WebP de hasta 900 px y subidos al bucket por producto. Ejecuta una vez:

```sh
npm run migrate:images
```

La tarea verifica la coincidencia entre cada producto y su foto local antes de subir; si no encuentra una coincidencia única, se detiene antes de actualizar la base de datos. Es repetible y conserva las URL ya migradas. El seed también mantiene las URL propias de Storage y omite nuevos enlaces de `postimg.cc`; esos productos quedan sin imagen hasta que se cargue una desde `/admin`.

Desde `/admin`, el dueño puede elegir JPG/PNG/WebP; el navegador limita el lado mayor a 900 px, convierte a WebP al 82 % y el servidor valida tipo, dimensiones y tamaño antes de subir. La imagen anterior solo se elimina después de que Supabase confirme el guardado del producto.

## 5. Acceso y verificación

- Entra a `/admin/login` y autentícate con `ADMIN_MASTER_PASSWORD`.
- La sesión dura 12 horas y usa cookie `HttpOnly`, `SameSite=Lax` y `Secure` en producción.
- Desde `/admin` puedes modificar la configuración comercial, categorías y productos. No se permite eliminar una categoría que todavía tenga productos.
- Comprueba el catálogo público, las tallas agotadas, el mensaje del pedido y las consultas de WhatsApp después de editar.

