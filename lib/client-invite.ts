import { z } from "zod";
import { isAdminEmail } from "@/lib/admin";
import { isExistingUserError } from "@/lib/login-errors";
import { PlainError } from "@/lib/plain-error";

// Admin → client → "Invite client": links one client login to one brand.
// Plain function with injected database/auth calls, so it is unit tested
// (tests/unit/client-invite.test.ts); the Supabase version lives in
// app/admin/clients/[id]/invite-actions.ts.
//
// Rules:
// - a real email, never an admin email;
// - a brand still owned by an admin (not linked yet) can be linked;
// - a brand already linked to a DIFFERENT client is refused: it never moves
//   to another login silently;
// - the same client again: nothing changes, they just log in;
// - an email that already has an account is linked without a new invite.

export const inviteEmailSchema = z.object({ email: z.email().max(254) });

export type InviteProfile = { id: string; email: string };

export type InviteDeps = {
  getBrand(brandId: string): Promise<{ id: string; owner_id: string } | null>;
  getProfile(id: string): Promise<InviteProfile | null>;
  findProfileByEmail(email: string): Promise<InviteProfile | null>;
  /** Sends Supabase's invite email; returns the new auth user id. */
  inviteUser(email: string): Promise<string>;
  saveCustomerProfile(id: string, email: string): Promise<void>;
  linkBrand(brandId: string, ownerId: string, email: string): Promise<void>;
  adminEmails?: string;
};

export type InviteResult = { status: "invited" | "linked_existing" | "already_linked"; email: string };

export function parseInviteEmail(raw: unknown): string | null {
  const parsed = inviteEmailSchema.safeParse({ email: String(raw ?? "").trim().toLowerCase() });
  return parsed.success ? parsed.data.email : null;
}

export async function inviteClient(brandId: string, rawEmail: unknown, deps: InviteDeps): Promise<InviteResult> {
  const email = parseInviteEmail(rawEmail);
  if (!email) throw new PlainError("Enter the client’s valid email address.");
  const isAdmin = (value: string | null | undefined) => isAdminEmail(value, deps.adminEmails ?? process.env.ADMIN_EMAILS);
  if (isAdmin(email)) throw new PlainError("Use a non-admin email for the client account.");

  const brand = await deps.getBrand(brandId);
  if (!brand) throw new PlainError("Client not found.");

  const owner = await deps.getProfile(brand.owner_id);
  const linkedToClient = owner !== null && !isAdmin(owner.email);
  if (linkedToClient && owner.email.toLowerCase() === email) {
    return { status: "already_linked", email };
  }
  if (linkedToClient) {
    throw new PlainError(
      `This client is already linked to ${owner.email}. The brand was not moved. If the login must change, ask a developer to unlink it first.`,
    );
  }

  const existing = await deps.findProfileByEmail(email);
  if (existing) {
    await deps.linkBrand(brand.id, existing.id, email);
    return { status: "linked_existing", email };
  }

  let userId: string;
  try {
    userId = await deps.inviteUser(email);
  } catch (error) {
    if (error && typeof error === "object" && isExistingUserError(error as { code?: string; message?: string })) {
      throw new PlainError("This email already has a login but no profile. Ask a developer to check it in Supabase.");
    }
    throw error;
  }
  await deps.saveCustomerProfile(userId, email);
  await deps.linkBrand(brand.id, userId, email);
  return { status: "invited", email };
}

export function inviteMessage(result: InviteResult): string {
  switch (result.status) {
    case "invited":
      return `Invite sent to ${result.email}. They can open the client dashboard from the email.`;
    case "linked_existing":
      return `${result.email} already has a login, so it is now linked to this client. They can log in at /login with that email.`;
    case "already_linked":
      return `${result.email} is already linked to this client. They can log in at /login with that email.`;
  }
}
