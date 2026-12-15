import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { AdminLoginForm } from "../../../components/AdminLoginForm";
import {
  ADMIN_SESSION_COOKIE,
  isValidAdminSession,
} from "../../../lib/admin-auth";

export default async function AdminLoginPage() {
  const cookieStore = await cookies();
  if (
    isValidAdminSession(cookieStore.get(ADMIN_SESSION_COOKIE)?.value)
  ) {
    redirect("/admin");
  }

  return <AdminLoginForm />;
}
