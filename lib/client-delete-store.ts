import "server-only";
import type { ClientDeleteStore, ClientFiles, DeleteTarget } from "@/lib/client-delete";
import { createAdminClient } from "@/lib/supabase/admin";

// Supabase side of "Delete client forever" (lib/client-delete.ts). Server only, secret key, called
// after requireAdmin. Every error is thrown as a plain Error (the action shows a plain message).

type Db = ReturnType<typeof createAdminClient>;

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`${what}: ${error?.message ?? "no answer"}`);
}

export function createClientDeleteStore(db: Db = createAdminClient()): ClientDeleteStore {
  return {
    async loadTarget(brandId: string): Promise<DeleteTarget | null> {
      const { data: brand, error } = await db.from("brands").select("id, name, owner_id").eq("id", brandId).maybeSingle();
      if (error) fail("load client", error);
      if (!brand) return null;
      const ownerId = brand.owner_id as string;
      const [owner, others, payments, subs, avatars, videos] = await Promise.all([
        db.from("profiles").select("email, role").eq("id", ownerId).maybeSingle(),
        db.from("brands").select("id", { count: "exact", head: true }).eq("owner_id", ownerId).neq("id", brandId),
        db.from("manual_payments").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
        db.from("subscriptions").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
        db.from("avatars").select("heygen_group_id, voice_id").eq("brand_id", brandId),
        db.from("videos").select("heygen_video_id, late_heygen_video_id, edit_run_id").eq("brand_id", brandId),
      ]);
      for (const [what, answer] of [
        ["load owner", owner],
        ["count other brands", others],
        ["count payments", payments],
        ["count subscriptions", subs],
        ["load twins", avatars],
        ["load videos", videos],
      ] as const) {
        if (answer.error) fail(what, answer.error);
      }
      const videoRows = (videos.data ?? []) as { heygen_video_id: string | null; late_heygen_video_id: string | null; edit_run_id: string | null }[];
      return {
        brand: { id: brand.id as string, name: (brand.name as string) ?? "", ownerId },
        owner: owner.data ? { email: owner.data.email as string, role: owner.data.role === "admin" ? "admin" : "customer" } : null,
        ownerOtherBrands: others.count ?? 0,
        ownerPaymentRows: (payments.count ?? 0) + (subs.count ?? 0),
        avatars: ((avatars.data ?? []) as { heygen_group_id: string | null; voice_id: string | null }[]).map((a) => ({
          groupId: a.heygen_group_id,
          voiceId: a.voice_id,
        })),
        heygenVideoIds: videoRows.flatMap((v) => [v.heygen_video_id, v.late_heygen_video_id]).filter((id): id is string => Boolean(id)),
        editRunIds: videoRows.map((v) => v.edit_run_id).filter((id): id is string => Boolean(id)),
      };
    },

    async deleteOutbox(brandId: string): Promise<number> {
      const { data, error } = await db.from("email_outbox").delete().eq("brand_id", brandId).select("id");
      if (error) fail("delete old emails", error);
      return data?.length ?? 0;
    },

    async deleteBrand(brandId: string): Promise<void> {
      const { error } = await db.from("brands").delete().eq("id", brandId);
      if (error) fail("delete client", error);
    },

    async deleteLogin(userId: string): Promise<void> {
      const { error } = await db.auth.admin.deleteUser(userId);
      if (error && !/not.?found/i.test(error.message)) fail("delete login", error);
    },

    async blockLogin(userId: string): Promise<void> {
      // About 100 years: the person can no longer sign in; their payment rows stay.
      const { error } = await db.auth.admin.updateUserById(userId, { ban_duration: "876000h" });
      if (error) fail("block login", error);
    },

    async audit(note: string): Promise<void> {
      const { error } = await db.from("provider_usage").insert({ provider: "other", kind: "other", status: "succeeded", cost_usd: 0, mock: false, note });
      if (error) fail("audit row", error);
    },
  };
}

/** Removes every file under the prefixes, walking sub-folders (Storage `list` is one level only). */
export function createClientFiles(db: Db = createAdminClient()): ClientFiles {
  return {
    async removeAll(bucket, prefixes) {
      const storage = db.storage.from(bucket);
      const paths: string[] = [];
      async function walk(folder: string, depth: number): Promise<void> {
        if (depth > 6) return;
        for (let offset = 0; ; offset += 1000) {
          const { data, error } = await storage.list(folder, { limit: 1000, offset });
          if (error) fail(`list ${bucket}/${folder}`, error);
          const entries = data ?? [];
          for (const entry of entries) {
            const full = `${folder}/${entry.name}`;
            // Folders come back without an id.
            if (entry.id === null) await walk(full, depth + 1);
            else paths.push(full);
          }
          if (entries.length < 1000) break;
        }
      }
      for (const prefix of prefixes) await walk(prefix.replace(/\/$/, ""), 0);
      for (let i = 0; i < paths.length; i += 100) {
        const { error } = await storage.remove(paths.slice(i, i + 100));
        if (error) fail(`remove ${bucket} files`, error);
      }
      return paths.length;
    },
  };
}
