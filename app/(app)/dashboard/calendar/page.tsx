import { Suspense } from "react";
import type { Metadata } from "next";
import { ClientFeedbackForm } from "@/components/customer/client-feedback-form";
import { LiveProgress } from "@/components/progress/live-progress";
import { ProgressLine } from "@/components/progress/progress-steps";
import { videoProgress } from "@/lib/progress";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { customerStatus, customerStatusClass, dateLabel, getCustomerWorkspace, hasOpenRequest, latestCustomerScript, planFullyApproved, topicApproved, AFTER_SCRIPT_APPROVAL, type CustomerPost } from "@/lib/customer-dashboard";

export const metadata: Metadata = { title: "Calendar · Creator Tool" };

export default function CalendarPage() {
  return <Suspense fallback={<p className="text-muted-foreground text-sm">Loading calendar…</p>}><CalendarContent /></Suspense>;
}

async function CalendarContent() {
  const { brand, posts, preview, openRequests } = await getCustomerWorkspace();
  if (!brand) return <EmptyPlan />;
  // Audit fix 27: "Approve plan" now really stamps the plan; show it.
  const approved = planFullyApproved(posts);
  return (
    <div className="space-y-6">
      {preview ? <PreviewNotice /> : null}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-muted-foreground text-sm">Your team plans the content. You approve the direction or suggest a change.</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Content Plan</h1>
        </div>
        {posts.length > 0 ? (
          approved ? (
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-sm text-emerald-700 dark:text-emerald-300">Plan approved ✓</span>
          ) : (
            <ClientFeedbackForm brandId={brand.id} kind="plan_approved" label="Approve plan" pendingLabel="Approving…" disabled={preview} variant="default" />
          )
        ) : null}
      </div>
      <LiveProgress
        items={posts.flatMap((post) => {
          const progress = videoProgress(post.status, "client");
          return progress ? [{ id: post.id, label: post.title, state: progress.state, headline: progress.headline }] : [];
        })}
      />
      <Card>
        <CardHeader>
          <CardTitle>Planned posts</CardTitle>
          <p className="text-muted-foreground text-sm">You can review every topic without changing the production workflow.</p>
        </CardHeader>
        <CardContent>
          {posts.length === 0 ? <p className="text-muted-foreground text-sm">No posts are planned yet.</p> : null}
          {/* Audit fix 35: cards on phones, the table from medium screens up. */}
          <ul className="space-y-3 md:hidden">
            {posts.map((post) => (
              <li key={post.id} className="rounded-xl border p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-muted-foreground text-xs">
                      {dateLabel(post.scheduled_for)} · {post.pillar ?? "General"}
                    </p>
                    <p className="mt-1 font-medium">{post.title}</p>
                  </div>
                  <StatusPill post={post} requested={hasOpenRequest(openRequests, post.id, "plan_change")} />
                </div>
                <ScriptPreview post={post} />
                <div className="mt-3">
                  <PlanAction post={post} brandId={brand.id} preview={preview} requested={hasOpenRequest(openRequests, post.id, "plan_change")} />
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="text-muted-foreground border-b text-xs uppercase tracking-wide">
                <tr>
                  <th className="px-3 py-3">Date</th>
                  <th className="px-3 py-3">Topic</th>
                  <th className="px-3 py-3">Pillar</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {posts.map((post) => (
                  <tr key={post.id} className="align-top">
                    <td className="px-3 py-4 whitespace-nowrap">{dateLabel(post.scheduled_for)}</td>
                    <td className="max-w-[260px] px-3 py-4">
                      <p className="font-medium">{post.title}</p>
                      <ScriptPreview post={post} />
                    </td>
                    <td className="text-muted-foreground px-3 py-4 whitespace-nowrap">{post.pillar ?? "General"}</td>
                    <td className="px-3 py-4 whitespace-nowrap">
                      <StatusPill post={post} requested={hasOpenRequest(openRequests, post.id, "plan_change")} />
                    </td>
                    <td className="min-w-[230px] px-3 py-4">
                      <PlanAction post={post} brandId={brand.id} preview={preview} requested={hasOpenRequest(openRequests, post.id, "plan_change")} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/** The post's state: where it is in production, plus the client's own decision on the topic. */
function StatusPill({ post, requested }: { post: CustomerPost; requested: boolean }) {
  const progress = videoProgress(post.status, "client");
  return (
    <span className="flex shrink-0 flex-col items-start gap-1.5">
      <span className={`whitespace-nowrap rounded-full border px-2.5 py-1 text-xs ${customerStatusClass(post.status)}`}>{customerStatus(post.status)}</span>
      {progress && progress.state !== "done" ? <ProgressLine progress={progress} /> : null}
      {requested ? (
        <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-200">Change requested</span>
      ) : topicApproved(post) ? (
        <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:text-emerald-200">Approved by you ✓</span>
      ) : null}
    </span>
  );
}

/**
 * What the client can do on a topic. After a change request: nothing to do, the team is on it.
 * After approving: a small "Suggest a change" link (a topic can still change). Otherwise the form.
 */
function PlanAction({ post, brandId, preview, requested }: { post: CustomerPost; brandId: string; preview: boolean; requested: boolean }) {
  const form = <ClientFeedbackForm brandId={brandId} postId={post.id} kind="plan_change" label="Suggest a change" pendingLabel="Sending…" placeholder="What should we change about this topic?" disabled={preview} />;
  if (requested) return <p className="text-muted-foreground text-xs">The team is updating this topic. You will see the new one here.</p>;
  if (AFTER_SCRIPT_APPROVAL.includes(post.status)) return <p className="text-muted-foreground text-xs">Nothing to do: the video is on its way.</p>;
  if (topicApproved(post)) {
    return (
      <details>
        <summary className="text-muted-foreground cursor-pointer text-xs hover:text-foreground">Suggest a change</summary>
        <div className="mt-2">{form}</div>
      </details>
    );
  }
  return form;
}

function ScriptPreview({ post }: { post: CustomerPost }) {
  const script = latestCustomerScript(post);
  return script?.display_text ? (
    <details className="mt-2">
      <summary className="text-primary cursor-pointer text-xs">Read script preview</summary>
      <p className="mt-2 max-w-md whitespace-pre-wrap text-xs leading-5">{script.display_text}</p>
    </details>
  ) : (
    <span className="text-muted-foreground mt-1 block text-xs">Script being prepared</span>
  );
}

function PreviewNotice() {
  return <div className="notice rounded-xl px-4 py-3 text-sm"><strong>Preview mode:</strong> You are viewing the client portal as an admin. Client actions are disabled.</div>;
}
function EmptyPlan() {
  return <Card><CardContent className="flex flex-col items-center px-6 py-16 text-center"><h1 className="text-2xl font-semibold">Your content plan is being prepared</h1><p className="text-muted-foreground mt-2 max-w-md text-sm">Your team will add topics here after the brand onboarding is complete.</p></CardContent></Card>;
}
