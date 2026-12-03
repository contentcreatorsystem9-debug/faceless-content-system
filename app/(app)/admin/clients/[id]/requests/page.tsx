import { CheckCircle2, Mail } from "lucide-react";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/admin/action-button";
import { AdminPage } from "@/components/admin/admin-page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getBrand } from "@/lib/brands";
import { feedbackLabel, listClientRequests, needsAction, type ClientRequestRow } from "@/lib/client-feedback-store";
import { emailClientAboutRequestAction, resolveClientFeedbackAction } from "../feedback-actions";

// Admin → client → Requests: every change the client asked for, with its status. The team fixes
// it (Edit topic, Rewrite with AI, Profile tab), presses Resolve if that did not already happen,
// then Email client, which works only once the request is resolved and only once per request.

export default function ClientRequestsPage({ params }: PageProps<"/admin/clients/[id]/requests">) {
  return (
    <AdminPage title="Requests" description="What the client asked for, its status, and the email that tells them it is done.">
      <RequestsList params={params} />
    </AdminPage>
  );
}

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

async function RequestsList({ params }: Pick<PageProps<"/admin/clients/[id]/requests">, "params">) {
  const { id } = await params;
  const brand = await getBrand(id);
  if (!brand) notFound();
  const { rows, notifiedReady } = await listClientRequests(brand.id);
  const requests = rows.filter((row) => needsAction(row.kind));
  const approvals = rows.filter((row) => !needsAction(row.kind));
  const open = requests.filter((row) => row.status === "open").length;
  const toEmail = requests.filter((row) => row.status === "resolved" && !row.notified_at).length;

  return (
    <div className="space-y-5">
      {notifiedReady ? null : (
        <div role="alert" className="rounded-xl border border-amber-500/40 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-50">
          One database step is missing: run migration <code>20261201030000_client_feedback_notified.sql</code> in Supabase. Until then Email client stays off.
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Open" value={open} tone={open > 0 ? "amber" : "muted"} />
        <Stat label="Done, client not emailed" value={toEmail} tone={toEmail > 0 ? "accent" : "muted"} />
        <Stat label="All requests" value={requests.length} tone="muted" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Change requests</CardTitle>
          <p className="text-muted-foreground text-sm">Fix it first (Edit topic, Rewrite with AI, or the Profile tab). Fixing it there marks it done and usually emails the client already.</p>
        </CardHeader>
        <CardContent>
          {requests.length === 0 ? (
            <p className="text-muted-foreground text-sm">No change requests from this client yet.</p>
          ) : (
            <ul className="divide-border divide-y">
              {requests.map((row) => (
                <RequestRow key={row.id} row={row} emailReady={notifiedReady} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {approvals.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Approvals</CardTitle>
            <p className="text-muted-foreground text-sm">A record of what the client approved. Nothing to do here.</p>
          </CardHeader>
          <CardContent>
            <ul className="divide-border divide-y text-sm">
              {approvals.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                    {feedbackLabel(row.kind)}
                    {row.post_title ? <span className="text-muted-foreground">· {row.post_title}</span> : null}
                  </span>
                  <time className="text-muted-foreground text-xs" dateTime={row.created_at}>
                    {when(row.created_at)}
                  </time>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function RequestRow({ row, emailReady }: { row: ClientRequestRow; emailReady: boolean }) {
  const resolved = row.status === "resolved";
  return (
    <li className="grid gap-3 py-4 text-sm md:grid-cols-[minmax(0,1fr)_14rem] md:items-start">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{feedbackLabel(row.kind)}</span>
          <StatusChip row={row} />
        </div>
        {row.post_title ? <p className="text-muted-foreground text-xs">Post: {row.post_title}</p> : null}
        {row.message ? (
          <blockquote className="border-primary/40 bg-muted/30 rounded-r-lg border-l-2 px-3 py-2 break-words whitespace-pre-wrap">{row.message}</blockquote>
        ) : (
          <p className="text-muted-foreground text-xs">No note.</p>
        )}
        <p className="text-muted-foreground text-xs">
          Asked {when(row.created_at)}
          {row.resolved_at ? ` · done ${when(row.resolved_at)}${row.resolved_by ? ` by ${row.resolved_by}` : ""}` : ""}
          {row.notified_at ? ` · client emailed ${when(row.notified_at)}` : ""}
        </p>
      </div>
      <div className="flex flex-col gap-2 md:items-stretch">
        {resolved ? null : <ActionButton action={resolveClientFeedbackAction.bind(null, row.id)} label="Resolve" pendingLabel="Saving…" variant="outline" size="sm" />}
        {row.notified_at ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="size-4" /> Client emailed
          </span>
        ) : resolved && emailReady ? (
          <ActionButton action={emailClientAboutRequestAction.bind(null, row.id)} label="Email client" pendingLabel="Sending…" size="sm" />
        ) : (
          <Button size="sm" disabled title={resolved ? "Run the missing database step first" : "Resolve the request first"}>
            <Mail className="size-4" /> Email client
          </Button>
        )}
      </div>
    </li>
  );
}

function StatusChip({ row }: { row: ClientRequestRow }) {
  const chip = "rounded-full border px-2 py-0.5 text-[11px] whitespace-nowrap";
  if (row.status === "open") return <span className={`${chip} border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200`}>Open</span>;
  if (row.notified_at) return <span className={`${chip} border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200`}>Done · client told</span>;
  return <span className={`${chip} border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-200`}>Done · email the client</span>;
}

function Stat({ label, value, tone }: { label: string; value: number; tone: "amber" | "accent" | "muted" }) {
  const box = { amber: "border-amber-500/40 bg-amber-500/10", accent: "border-primary/40 bg-primary/10", muted: "bg-muted/20" }[tone];
  return (
    <div className={`rounded-xl border p-3 ${box}`}>
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}
