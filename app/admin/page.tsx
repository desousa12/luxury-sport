import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { AdminDashboard } from "../../components/AdminDashboard";
import {
  ADMIN_SESSION_COOKIE,
  isValidAdminSession,
} from "../../lib/admin-auth";
import { getAdminDashboardData } from "../../lib/supabase";

export default async function AdminPage() {
  const cookieStore = await cookies();
  if (
    !isValidAdminSession(cookieStore.get(ADMIN_SESSION_COOKIE)?.value)
  ) {
    redirect("/admin/login");
  }

  try {
    const data = await getAdminDashboardData();
    return (
      <AdminDashboard
        initialCategories={data.categories}
        initialProducts={data.products}
        initialSettings={data.settings}
      />
    );
  } catch (error) {
    return (
      <main className="min-h-screen bg-slate-100 p-6 text-slate-900">
        <section className="mx-auto max-w-2xl rounded-2xl bg-white p-6 shadow">
          <h1 className="text-xl font-bold">No se pudo cargar el panel</h1>
          <p className="mt-3 text-sm text-red-700" role="alert">
            {error instanceof Error
              ? error.message
              : "Error inesperado al consultar Supabase."}
          </p>
        </section>
      </main>
    );
  }
}
