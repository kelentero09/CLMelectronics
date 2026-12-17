import { prisma } from "@/lib/db";
import { hashToken } from "@/lib/tokens";

/**
 * Looks up an invite by its token. Only sha256(token) is stored, so a leaked
 * database value can't be used as an invite link.
 */
export async function findUserByInviteToken(token: string) {
  const t = String(token || "").trim();
  if (!t || t.length > 128 || !/^[a-f0-9]+$/i.test(t)) return null;
  return prisma.user.findUnique({ where: { inviteToken: hashToken(t) } });
}
