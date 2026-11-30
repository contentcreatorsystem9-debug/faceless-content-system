import { parseAdminEmails } from "@/lib/admin";
import { PlainError } from "@/lib/plain-error";

// Who owns a new managed brand until the client is invited: the admin who
// made it. brands.owner_id must be a real profile id (uuid). With the
// laptop-only auth bypass the "admin" is not a real user, so we use the
// profile of the first ADMIN_EMAILS admin who has logged in at least once.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const NO_ADMIN_PROFILE =
  "No admin profile found. Log in once (without the bypass) with an email from ADMIN_EMAILS, then try again.";

export async function resolveBrandOwnerId(
  adminId: string,
  findProfileIdByEmails: (emails: string[]) => Promise<string | null>,
  rawAdminEmails: string | undefined = process.env.ADMIN_EMAILS,
): Promise<string> {
  if (UUID.test(adminId)) return adminId;
  const emails = parseAdminEmails(rawAdminEmails);
  const found = emails.length > 0 ? await findProfileIdByEmails(emails) : null;
  if (!found) throw new PlainError(NO_ADMIN_PROFILE);
  return found;
}
