"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type LoginErrorType = "credentials" | "server" | "config" | "unknown";

export function AdminLoginForm() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [errorType, setErrorType] = useState<LoginErrorType>("unknown");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setErrorType("unknown");
    setIsSubmitting(true);

    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await response.json()) as { error?: string };

      if (!response.ok) {
        // Diferenciar tipos de error basado en el status code
        if (response.status === 401) {
          setErrorType("credentials");
          throw new Error(data.error ?? "Contraseña incorrecta. Inténtalo de nuevo.");
        }
        if (response.status === 503) {
          setErrorType("config");
          throw new Error(
            data.error ?? "Configuración incompleta: falta ADMIN_MASTER_PASSWORD en el servidor."
          );
        }
        setErrorType("server");
        throw new Error(
          data.error ?? "Error del servidor. Verifica tu conexión e inténtalo de nuevo."
        );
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

  const getErrorIcon = () => {
    switch (errorType) {
      case "credentials":
        return (
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
        );
      case "config":
        return (
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
            <path fillRule="evenodd" d="M8.485 2.495c.673-.673 1.767-.673 2.439 0l3.901 3.901c.673.673.673 1.767 0 2.439l-1.293 1.293a1 1 0 01-1.414 0l-1.707-1.707a1 1 0 00-1.414 0L6.079 9.63a1 1 0 00-1.414 0l-1.293 1.293c-.673.673-.673 1.767 0 2.439l3.901 3.901c.673.673 1.767.673 2.439 0l3.901-3.901c.673-.673.673-1.767 0-2.439L13.361 2.5a1 1 0 00-1.414 0l-1.707 1.707a1 1 0 01-1.414 0l-1.293-1.293z" clipRule="evenodd" />
          </svg>
        );
      case "server":
        return (
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
          </svg>
        );
      default:
        return (
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
          </svg>
        );
    }
  };

  const getErrorTitle = () => {
    switch (errorType) {
      case "credentials":
        return "Credenciales inválidas";
      case "config":
        return "Configuración requerida";
      case "server":
        return "Error del servidor";
      default:
        return "Error";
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
          <div
            className="mt-3 rounded-xl p-3 text-sm flex items-start gap-3"
            role="alert"
            style={{
              backgroundColor:
                errorType === "credentials"
                  ? "#fef2f2"
                  : errorType === "config"
                  ? "#fffbeb"
                  : errorType === "server"
                  ? "#fef3c7"
                  : "#fef2f2",
              border:
                errorType === "credentials"
                  ? "1px solid #fecaca"
                  : errorType === "config"
                  ? "1px solid #fde68a"
                  : errorType === "server"
                  ? "1px solid #fcd34d"
                  : "1px solid #fecaca",
              color:
                errorType === "credentials"
                  ? "#991b1b"
                  : errorType === "config"
                  ? "#92400e"
                  : errorType === "server"
                  ? "#92400e"
                  : "#991b1b",
            }}
          >
            <div className="flex-shrink-0 mt-0.5" style={{ color: "inherit" }}>
              {getErrorIcon()}
            </div>
            <div>
              <p className="font-semibold">{getErrorTitle()}</p>
              <p className="mt-0.5 opacity-90">{error}</p>
              {errorType === "credentials" && (
                <p className="mt-1.5 text-xs opacity-75">
                  Asegúrate de escribir la contraseña exactamente como está configurada.
                </p>
              )}
              {errorType === "config" && (
                <p className="mt-1.5 text-xs opacity-75">
                  Contacta al desarrollador para configurar ADMIN_MASTER_PASSWORD (mín. 12 caracteres)
                  y ADMIN_SESSION_SECRET en las variables de entorno del servidor.
                </p>
              )}
              {errorType === "server" && (
                <p className="mt-1.5 text-xs opacity-75">
                  Verifica tu conexión a internet. Si el problema persiste, revisa los logs del servidor.
                </p>
              )}
            </div>
          </div>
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
