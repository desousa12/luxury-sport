"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export function AdminLoginForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error ?? "No se pudo iniciar sesión.");
      }

      router.replace("/admin");
      router.refresh();
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : "No se pudo iniciar sesión.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-8 text-slate-900">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-3xl bg-white p-7 shadow-xl"
      >
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
          Luxury Sport
        </p>
        <h1 className="mt-2 text-2xl font-bold">Acceso administrador</h1>
        <p className="mt-2 text-sm text-slate-600">
          Ingresa la contraseña maestra para administrar la tienda.
        </p>
        <label className="mt-6 block text-sm font-medium" htmlFor="admin-password">
          Contraseña maestra
        </label>
        <input
          id="admin-password"
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3 text-base"
          type="password"
          autoComplete="current-password"
          required
          autoFocus
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {error ? (
          <p className="mt-3 text-sm text-red-700" role="alert">
            {error}
          </p>
        ) : null}
        <button
          className="mt-5 w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
          type="submit"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Verificando..." : "Entrar"}
        </button>
        <a
          href="/"
          className="mt-4 block text-center text-sm text-slate-600 underline"
        >
          Volver a la tienda
        </a>
      </form>
    </main>
  );
}
