/**
 * Authorization helpers. Authentication (logged in?) vs authorization (ADMIN?).
 * Every admin page and mutation must go through requireAdmin().
 *
 * Two levels:
 * - ADMIN: manages the website (products, categories, content, inquiries...)
 *   and other admins (/admin/users).
 * - Superadmin: the ADMIN whose email equals SUPERADMIN_EMAIL (wrangler.jsonc
 *   `vars`). Has everything an admin has, and is protected: no other admin can
 *   disable, remove or re-invite that account (app/actions/users.ts).
 *
 * NOTE: requireAdmin() uses redirect(), which throws. In server actions call it
 * BEFORE any try/catch (or rethrow with unstable_rethrow) so the redirect works.
 */
import { cache } from "react";
import { redirect } from "next/navigation";
import { getAuthUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

/** The superadmin's email (lower case), or "" if none is configured. */
export function getSuperAdminEmail(): string {
  return (process.env.SUPERADMIN_EMAIL || "").trim().toLowerCase();
}

/** True if this email is the superadmin's, whatever the state of the account. */
export function isSuperAdminEmail(email: string | null | undefined): boolean {
  const superEmail = getSuperAdminEmail();
  return !!superEmail && !!email && email.trim().toLowerCase() === superEmail;
}

export function isSuperAdmin(user: { email: string; role: string; isActive?: boolean } | null | undefined): boolean {
  const superEmail = getSuperAdminEmail();
  return !!user && !!superEmail && user.role === "ADMIN" && user.isActive !== false && user.email.toLowerCase() === superEmail;
}

/** App user for the current request — deduplicated per request via cache(). */
const findAppUser = cache(async (id: string) => {
  return prisma.user.findUnique({ where: { id } });
});

export async function getCurrentAppUser() {
  const authUser = await getAuthUser();
  if (!authUser) return null;
  try {
    return await findAppUser(authUser.id);
  } catch {
    return null;
  }
}

export async function requireAdmin() {
  const authUser = await getAuthUser();
  if (!authUser) redirect("/login?redirect=/admin");
  let appUser = null;
  try {
    appUser = await findAppUser(authUser.id);
  } catch {
    throw new Error("DATABASE_UNAVAILABLE: cannot verify admin role. Check the D1 binding (see CLOUDFLARE_SETUP.md).");
  }
  if (!appUser || appUser.role !== "ADMIN") redirect("/login?error=forbidden");
  if (appUser.isActive === false) redirect("/login?error=disabled");
  return { authUser, appUser };
}

export async function isAdmin(): Promise<boolean> {
  try {
    const appUser = await getCurrentAppUser();
    return appUser?.role === "ADMIN" && appUser.isActive !== false;
  } catch {
    return false;
  }
}
