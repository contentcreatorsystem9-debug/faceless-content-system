import "server-only";
import type { ClientNotice } from "@/lib/admin-notify";
import { getBrand } from "@/lib/brands";
import { runClaudeTask } from "@/lib/claude";

// Client emails (1 Dec 2026, owner: "emails should be written by the AI"): the fixed message
// stays ours (clear, tested), and the AI adds one warm sentence for this client on top
// (task client_email_line, FAST, effort low, prompt prompts/client-email-line.md). It is only a
// nice extra: no brand, a refusal, an error or a slow answer (EMAIL_LINE_WAIT_MS) → no line.

export const EMAIL_LINE_WAIT_MS = 15_000;

/** One clean sentence, or null when the answer looks wrong (a link, markup, too short or long). */
export function cleanEmailLine(raw: string): string | null {
  const line = raw.replace(/\s+/g, " ").trim().replace(/^["'“”]+|["'“”]+$/g, "").trim();
  if (line.length < 20 || line.length > 240) return null;
  if (/https?:|www\.|<|>|\{|\}/i.test(line)) return null;
  return line;
}

export async function emailPersonalLine(brandId: string, notice: ClientNotice): Promise<string | null> {
  try {
    const brand = await getBrand(brandId);
    if (!brand) return null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const slow = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), EMAIL_LINE_WAIT_MS);
    });
    const answer = await Promise.race([
      runClaudeTask("client_email_line", {
        brand,
        input: { client_name: brand.name, subject: notice.subject, message: notice.lines.filter((line) => line.trim()) },
      }),
      slow,
    ]).finally(() => clearTimeout(timer));
    return answer ? cleanEmailLine(answer.line) : null;
  } catch (error) {
    console.error("[notify] personal line skipped:", error instanceof Error ? error.message : error);
    return null;
  }
}
