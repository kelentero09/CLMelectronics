import { prisma } from "@/lib/db";
import { isSuperAdminEmail, requireAdmin } from "@/lib/authz";
import { UsersManager } from "@/components/dashboard/users-manager";

export const dynamic = "force-dynamic";
export const metadata = { title: "Manage Users — Admin" };

const USERS_PAGE_SIZE = 10;

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page || 1) || 1);
  const { appUser: currentUser } = await requireAdmin();

  let users: Awaited<ReturnType<typeof prisma.user.findMany>> = [];
  let total = 0;
  let error: string | null = null;
  try {
    const [usersData, totalCount] = await Promise.all([
      prisma.user.findMany({ 
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * USERS_PAGE_SIZE,
        take: USERS_PAGE_SIZE,
      }),
      prisma.user.count(),
    ]);
    users = usersData;
    total = totalCount;
  } catch (e) {
    console.error("[admin/users] query failed", e);
    error = "Could not load users — database unavailable.";
  }

  const totalPages = Math.max(1, Math.ceil(total / USERS_PAGE_SIZE));

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-navy-900">Manage Users ({total})</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Invite admins by email. Invited users receive an email to set their own password — no one else sees it.
            Only <span className="font-semibold">active admins</span> can see this page. The superadmin account is protected and can’t be disabled or removed.
          </p>
        </div>
      </div>

      {error ? (
        <div className="mt-6 rounded border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">{error}</div>
      ) : (
        <UsersManager
          users={users.map((u) => ({
            id: u.id,
            email: u.email,
            name: u.name,
            role: isSuperAdminEmail(u.email) ? "SUPERADMIN" : u.role,
            isActive: u.isActive,
            invitedAt: u.invitedAt ? u.invitedAt.toISOString() : null,
            inviteAccepted: u.inviteAccepted,
            createdAt: u.createdAt.toISOString(),
          }))}
          currentUserEmail={currentUser.email}
          currentPage={page}
          totalPages={totalPages}
          baseUrl="/admin/users"
        />
      )}

      <div className="mt-6 rounded border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-600">
        <p className="font-semibold text-slate-700">How invites work</p>
        <ol className="mt-1 list-decimal space-y-1 pl-5">
          <li>Enter email → Invite → a one-time link (valid 24 hours) is emailed, or shown to copy if email isn’t configured.</li>
          <li>Invitee clicks email → sets password on first visit → then logs in at <code className="rounded bg-white px-1 py-0.5">/login</code>.</li>
          <li>Disable = block login (signs them out) but keep the record. Remove = delete the user, their password and sessions.</li>
          <li>You cannot disable/remove yourself, the superadmin, or the last active admin.</li>
        </ol>
      </div>
    </div>
  );
}
