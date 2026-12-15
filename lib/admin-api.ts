import { revalidatePath } from "next/cache";

import {
  ADMIN_SESSION_COOKIE,
  isValidAdminSession,
} from "./admin-auth";

export function isAuthorizedAdminRequest(request: Request): boolean {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const sessionCookie = cookieHeader
    .split(";")
    .map((cookie) => cookie.trim())
    .find((cookie) => cookie.startsWith(`${ADMIN_SESSION_COOKIE}=`));

  if (!sessionCookie) return false;
  return isValidAdminSession(
    sessionCookie.slice(ADMIN_SESSION_COOKIE.length + 1),
  );
}

export function errorResponse(error: unknown, status = 500) {
  const message =
    error instanceof Error ? error.message : "Ocurrió un error inesperado.";
  console.error("[LuxurySport] Error en API administrativa.", error);
  return Response.json({ error: message }, { status });
}

export function revalidateStoreRoutes() {
  revalidatePath("/");
  revalidatePath("/admin");
}

export function categorySlug(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  return slug || "categoria";
}

export function parseStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 30) return null;

  const items = value
    .map((item) => (typeof item === "string" ? item.trim().toUpperCase() : ""))
    .filter(Boolean);

  if (items.some((item) => item.length > 20)) return null;
  return [...new Set(items)];
}

export function normalizedWhatsAppNumber(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  if (!/^[\d\s()+.-]+$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  return /^\d{8,15}$/.test(digits) ? digits : null;
}
