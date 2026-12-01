import { Suspense } from "react";
import type { Metadata } from "next";
import { CheckCircle2, Clock3, FileText, Search } from "lucide-react";
import { ClientFeedbackForm } from "@/components/customer/client-feedback-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AFTER_SCRIPT_APPROVAL, customerStatus, customerStatusClass, getCustomerWorkspace, hasOpenRequest, latestCustomerScript, type CustomerPost } from "@/lib/customer-dashboard";

export const metadata: Metadata = { title: "Scripts · Creator Tool" };

export default function ScriptsPage() { return <Suspense fallback={<p className="text-muted-foreground text-sm">Loading scripts…</p>}><ScriptsContent /></Suspense>; }

async function ScriptsContent() {
  const { brand, posts, preview, openRequests } = await getCustomerWorkspace();
  const withScripts = posts.map((post) => ({ post, script: latestCustomerScript(post) })).filter((item) => item.script);
  return <div className="space-y-6">{preview ? <PreviewNotice /> : null}<div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end"><div><p className="text-primary text-xs font-semibold tracking-[0.18em] uppercase">Content workspace</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Script Review</h1><p className="text-muted-foreground mt-2 text-sm">Your team writes and checks the scripts. You give the final voice-and-topic feedback.</p></div><div className="text-muted-foreground flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs"><Search className="size-3.5" /> {withScripts.length} scripts</div></div>{withScripts.length === 0 ? <Card><CardContent className="flex flex-col items-center px-6 py-16 text-center"><FileText className="size-8 text-primary" /><h2 className="mt-4 font-semibold">No scripts yet</h2><p className="text-muted-foreground mt-2 max-w-md text-sm">Your team will write scripts from your approved content plan. They will appear here for you to read.</p></CardContent></Card> : <div className="grid gap-4 lg:grid-cols-2">{withScripts.map(({ post, script }) => <Card key={post.id}><CardHeader className="flex flex-row items-start justify-between gap-4 border-b border-white/10"><div><p className="text-muted-foreground text-xs">{post.pillar ?? "General"}</p><CardTitle className="mt-1 text-lg">{post.title}</CardTitle></div><StatusPill status={post.status} /></CardHeader><CardContent className="space-y-4 pt-5"><p className="text-muted-foreground text-xs">Version {script!.version}</p><div className="rounded-xl border border-white/10 bg-black/10 p-4 text-sm leading-7 whitespace-pre-wrap">{script!.display_text ?? "Script text is being prepared."}</div><details className="rounded-xl border border-white/10 px-4 py-3"><summary className="cursor-pointer text-sm font-medium">View script details</summary><div className="text-muted-foreground mt-3 space-y-2 text-sm"><p><span className="text-foreground font-medium">Scheduled:</span> {new Date(post.scheduled_for).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</p></div></details>{brand ? <ScriptAction post={post} scriptId={script!.id} brandId={brand.id} preview={preview} requested={hasOpenRequest(openRequests, post.id, "script_change")} /> : null}</CardContent></Card>)}</div>}</div>;
}

function StatusPill({ status }: { status: string }) { return <span className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] ${customerStatusClass(status)}`}>{customerStatus(status)}</span>; }
function PreviewNotice() { return <div className="notice rounded-xl px-4 py-3 text-sm"><strong>Preview mode:</strong> Read-only client view.</div>; }


/**
 * What the client sees under a script: the Approve / Request changes forms only while it waits for
 * them; afterwards a clear status (green when approved, amber while the team rewrites it).
 */
function ScriptAction({ post, scriptId, brandId, preview, requested }: { post: CustomerPost; scriptId: string; brandId: string; preview: boolean; requested: boolean }) {
  if (post.status === "script_review" && requested) {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-50 p-4 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-50">
        <Clock3 className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
        <div><p className="font-medium">Changes requested</p><p className="mt-1 opacity-80">The team is rewriting this script with your note. You will get an email when the new version is ready.</p></div>
      </div>
    );
  }
  if (post.status === "script_review") {
    return (
      <div className="grid gap-3 rounded-xl border border-primary/20 bg-primary/[0.06] p-4">
        <div><p className="text-sm font-medium">Ready for your review</p><p className="text-muted-foreground mt-1 text-xs">Approve it for production, or tell the team what to adjust.</p></div>
        <ClientFeedbackForm brandId={brandId} postId={post.id} scriptId={scriptId} kind="script_approved" label="Approve script" pendingLabel="Approving…" disabled={preview} variant="default" />
        <ClientFeedbackForm brandId={brandId} postId={post.id} scriptId={scriptId} kind="script_change" label="Request changes" pendingLabel="Sending…" placeholder="What should the team change in this script?" disabled={preview} />
      </div>
    );
  }
  if (AFTER_SCRIPT_APPROVAL.includes(post.status)) {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-emerald-500/40 bg-emerald-50 p-4 text-sm text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-50">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <div><p className="font-medium">Script approved ✓</p><p className="mt-1 opacity-80">Your video is being made from this script. We will email you when it is ready to watch.</p></div>
      </div>
    );
  }
  return null;
}
