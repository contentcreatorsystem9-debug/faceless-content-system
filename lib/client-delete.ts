import { PlainError } from "@/lib/plain-error";
import type { HeygenDeleteResult } from "@/lib/heygen";

// "Delete client forever" (owner, 12 Dec 2026). Our privacy policy promises: "Ask us to delete your
// recording, your twin and your cloned voice at any time." This does it in an order that can be run
// again safely if anything stops half way:
//
//   1. HeyGen: every video we made there, the twin (avatar group + all its looks), the cloned voice.
//      A 404 counts as done. If HeyGen fails, NOTHING else is touched (we still need the ids to
//      try again), and the admin gets a plain "try again".
//   2. Our files: consent clips (consent-clips/<brand>/…) and videos (raw/, final/, progress/, backgrounds/<brand>/).
//   3. The background jobs still editing this client's videos are stopped (best effort).
//   4. Optional: one "your data is deleted" email to the client (before the rows go, it needs the brand).
//   5. Every email row for this client in email_outbox (they hold the address and the text).
//   6. The brand row: Postgres cascades it to posts, scripts, videos, consents, avatars, versions,
//      reviews, requests and the rest. Money records (provider_usage, ai_usage) keep their numbers
//      with the brand set to empty.
//   7. The login account: deleted, unless the person is an admin, owns another brand (then kept), or
//      has payment records (then the login is blocked and the payment rows are kept).
//   8. One audit row (provider_usage, provider/kind "other", cost 0): who, when, what was removed.
//      No client name in it.

export type DeleteTarget = {
  brand: { id: string; name: string; ownerId: string };
  owner: { email: string; role: "admin" | "customer" } | null;
  /** Other brands with the same owner (the account is kept when there are any). */
  ownerOtherBrands: number;
  /** Payment or subscription rows for the owner (the login is blocked instead of deleted). */
  ownerPaymentRows: number;
  avatars: { groupId: string | null; voiceId: string | null }[];
  /** Every HeyGen video id we know for this client, including late renders. */
  heygenVideoIds: string[];
  /** Background edit runs still recorded on this client's videos. */
  editRunIds: string[];
};

export type ClientDeleteStore = {
  loadTarget(brandId: string): Promise<DeleteTarget | null>;
  deleteOutbox(brandId: string): Promise<number>;
  deleteBrand(brandId: string): Promise<void>;
  deleteLogin(userId: string): Promise<void>;
  blockLogin(userId: string): Promise<void>;
  audit(note: string): Promise<void>;
};

export type ClientFiles = {
  /** Removes every file under these prefixes; returns how many were removed. */
  removeAll(bucket: "consent-clips" | "videos", prefixes: string[]): Promise<number>;
};

export type HeygenDeleter = {
  deleteAvatarGroup(groupId: string): Promise<HeygenDeleteResult>;
  deleteVoice(voiceId: string): Promise<HeygenDeleteResult>;
  deleteVideo(videoId: string): Promise<HeygenDeleteResult>;
};

export type DeleteClientDeps = {
  store: ClientDeleteStore;
  files: ClientFiles;
  heygen: HeygenDeleter;
  /** True when HeyGen is in test mode (MOCK_HEYGEN): nothing really reaches HeyGen, so we say so. */
  heygenMock?: boolean;
  /** Stops one background run (best effort; a failure is only logged). */
  cancelRun?: (runId: string) => Promise<void>;
  /** Sends the "your data is deleted" email; returns false when it could not be sent. */
  notifyClient?: (brandId: string) => Promise<boolean>;
  adminEmails: string[];
  log?: (message: string) => void;
};

export type DeleteClientInput = {
  brandId: string;
  /** The client name the admin typed; must match the brand name. */
  typedName: string;
  /** The "I understand this cannot be undone" box. */
  confirmed: boolean;
  /** Who pressed it (admin email), for the audit row. */
  adminEmail: string;
  emailClient: boolean;
};

export type DeleteClientResult = {
  heygen: { groups: number; voices: number; videos: number };
  /** HeyGen was in test mode: its twin, voice and videos were NOT deleted (do it in HeyGen by hand). */
  heygenMock: boolean;
  files: number;
  emails: number;
  account: "deleted" | "blocked" | "kept";
  clientEmailed: boolean;
};

export const DELETE_NAME_MISMATCH = "The name you typed does not match this client. Nothing was deleted.";
export const DELETE_NOT_CONFIRMED = "Tick the box to confirm that this cannot be undone. Nothing was deleted.";
export const DELETE_HEYGEN_FAILED =
  "HeyGen did not delete the twin, voice or videos just now, so nothing else was deleted. Try again in a few minutes.";
export const DELETE_FILES_FAILED =
  "The twin and voice were deleted at HeyGen, but some files could not be removed, so the client is still listed. Press Delete again to finish.";

/** Same name, ignoring case, extra spaces and curly quotes. */
export function sameClientName(typed: string, name: string): boolean {
  const norm = (s: string) => s.normalize("NFKC").replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
  return norm(typed) !== "" && norm(typed) === norm(name);
}

/** Where this client's files live in Storage. */
export function clientFilePrefixes(brandId: string): { consents: string[]; videos: string[] } {
  if (!/^[0-9a-f-]{36}$/i.test(brandId)) throw new PlainError("That client was not found.");
  return { consents: [`${brandId}/`], videos: [`raw/${brandId}/`, `final/${brandId}/`, `progress/${brandId}/`, `backgrounds/${brandId}/`] };
}

export async function deleteClientForever(input: DeleteClientInput, deps: DeleteClientDeps): Promise<DeleteClientResult> {
  const log = deps.log ?? ((message: string) => console.info(message));
  const target = await deps.store.loadTarget(input.brandId);
  if (!target) throw new PlainError("That client was not found. It may already be deleted.");
  if (!input.confirmed) throw new PlainError(DELETE_NOT_CONFIRMED);
  if (!sameClientName(input.typedName, target.brand.name)) throw new PlainError(DELETE_NAME_MISMATCH);
  const prefixes = clientFilePrefixes(target.brand.id);

  // 1. HeyGen first: if it fails we still have every id, so the admin can simply press again.
  const heygen = { groups: 0, voices: 0, videos: 0 };
  try {
    for (const id of unique(target.heygenVideoIds)) {
      await deps.heygen.deleteVideo(id);
      heygen.videos++;
    }
    for (const id of unique(target.avatars.map((a) => a.groupId))) {
      await deps.heygen.deleteAvatarGroup(id);
      heygen.groups++;
    }
    for (const id of unique(target.avatars.map((a) => a.voiceId))) {
      await deps.heygen.deleteVoice(id);
      heygen.voices++;
    }
  } catch (error) {
    log(`[delete-client] HeyGen delete failed brand=${target.brand.id}: ${error instanceof Error ? error.message : "unknown"}`);
    throw new PlainError(DELETE_HEYGEN_FAILED, { cause: error });
  }

  // 2. Our files.
  let files = 0;
  try {
    files += await deps.files.removeAll("consent-clips", prefixes.consents);
    files += await deps.files.removeAll("videos", prefixes.videos);
  } catch (error) {
    log(`[delete-client] file delete failed brand=${target.brand.id}: ${error instanceof Error ? error.message : "unknown"}`);
    throw new PlainError(DELETE_FILES_FAILED, { cause: error });
  }

  // 3. Stop edits still running for this client (their saves would fail anyway once the rows are gone).
  for (const run of unique(target.editRunIds)) {
    try {
      await deps.cancelRun?.(run);
    } catch {
      log(`[delete-client] could not stop run ${run} (it will fail on its own)`);
    }
  }

  // 4 + 5. If asked, the one email that says it is done (it needs the brand row to find the
  // address), THEN every email row for this client, that one included, so no address stays behind.
  const clientEmailed = input.emailClient && deps.notifyClient ? await deps.notifyClient(target.brand.id).catch(() => false) : false;
  const emails = await deps.store.deleteOutbox(target.brand.id);

  // 6. The brand and everything that hangs off it.
  await deps.store.deleteBrand(target.brand.id);

  // 7. The login account.
  const ownerIsAdmin =
    target.owner?.role === "admin" || (target.owner ? deps.adminEmails.includes(target.owner.email.trim().toLowerCase()) : false);
  let account: DeleteClientResult["account"] = "kept";
  if (target.owner && !ownerIsAdmin && target.ownerOtherBrands === 0) {
    if (target.ownerPaymentRows > 0) {
      await deps.store.blockLogin(target.brand.ownerId);
      account = "blocked";
    } else {
      await deps.store.deleteLogin(target.brand.ownerId);
      account = "deleted";
    }
  }

  // 8. Audit (no client name, no email address).
  const heygenMock = deps.heygenMock === true;
  const result: DeleteClientResult = { heygen, heygenMock, files, emails, account, clientEmailed };
  await deps.store
    .audit(
      `client_deleted brand=${target.brand.id} by=${input.adminEmail} heygen_groups=${heygen.groups} heygen_voices=${heygen.voices} ` +
        `heygen_videos=${heygen.videos} heygen_mock=${heygenMock} files=${files} emails=${emails} account=${account} client_emailed=${clientEmailed}`,
    )
    .catch((error) => log(`[delete-client] audit row not saved: ${error instanceof Error ? error.message : "unknown"}`));
  log(`[delete-client] done brand=${target.brand.id} account=${account} files=${files}`);
  return result;
}

function unique(values: (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((v): v is string => typeof v === "string" && v.trim() !== ""))];
}
