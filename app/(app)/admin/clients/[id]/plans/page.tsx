import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/admin-page";
import { ActionButton } from "@/components/admin/action-button";
import { PlanList } from "@/components/admin/plan-view";
import { ActionForm } from "@/components/admin/action-form";
import { RewriteWithAi, ScriptReviewActions } from "@/components/admin/script-review-actions";
import { TopicEditForm } from "@/components/admin/topic-edit-form";
import { listClientFeedback } from "@/lib/client-feedback-store";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getBrand } from "@/lib/brands";
import { isMockHeygen } from "@/lib/config";
import { listPosts } from "@/lib/posts";
import { canOfferRewriteAnyway, canRetryVideo } from "@/lib/qa/script-override";
import { canRunChecks, latestScript } from "@/lib/qa/can-run-checks";
import { checkScript, editTopicAction, planNextFourWeeks, reviewScriptAction, rewriteAnyway, writeScript } from "../actions";
import { makeVideoAction, retryVideoAction } from "../render-actions";

export default function PlansPage({ params }: PageProps<"/admin/clients/[id]/plans">) {
  return (
    <AdminPage title="Content plans" description="Plan the client’s content calendar before writing scripts.">
      <Plans params={params} />
    </AdminPage>
  );
}

async function Plans({ params }: Pick<PageProps<"/admin/clients/[id]/plans">, "params">) {
  const { id } = await params;
  const brand = await getBrand(id);
  if (!brand) notFound();
  const posts = await listPosts(brand.id);
  // The client's open change notes, newest first: shown beside the post and pre-filled for the AI.
  const open = (await listClientFeedback(brand.id)).filter((r) => r.status === "open");
  const noteFor = (postId: string, kind: "plan_change" | "script_change") => open.find((r) => r.post_id === postId && r.kind === kind)?.message ?? null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{brand.name} content calendar</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <ActionButton action={planNextFourWeeks.bind(null, brand.id)} label="Plan next 4 weeks" pendingLabel="Planning…" size="lg" />
        {posts.length > 0 ? (
          <>
            <PlanList
              posts={posts}
              timezone="Asia/Karachi"
              requests={Object.fromEntries(posts.map((post) => [post.id, noteFor(post.id, "plan_change") ?? noteFor(post.id, "script_change")]))}
              actions={(post) => {
                const latest = latestScript(post.scripts);
                if (post.status === "planned" && post.scripts.length === 0) {
                  const topicNote = noteFor(post.id, "plan_change");
                  return (
                    <div className="space-y-3">
                      <ActionButton action={writeScript.bind(null, post.id)} label="Write script" pendingLabel="Writing…" variant="outline" size="sm" />
                      <details open={Boolean(topicNote)} className="text-sm">
                        <summary className="text-primary cursor-pointer text-xs">Edit topic</summary>
                        <div className="mt-2">
                          <TopicEditForm action={editTopicAction.bind(null, post.id)} title={post.title} hook={post.hook} clientNote={topicNote} />
                        </div>
                      </details>
                    </div>
                  );
                }
                if (post.status === "script_review" && latest?.qa_status === "passed") {
                  const topicNote = noteFor(post.id, "plan_change");
                  return (
                    <div className="space-y-3">
                      <ScriptReviewActions
                        approve={reviewScriptAction.bind(null, latest.id, "approve")}
                        rewrite={canOfferRewriteAnyway(post) ? rewriteAnyway.bind(null, latest.id) : undefined}
                        clientNote={noteFor(post.id, "script_change")}
                      />
                      <details open={Boolean(topicNote)} className="border-t pt-3 text-sm">
                        <summary className="text-primary cursor-pointer text-xs">Edit topic</summary>
                        <div className="mt-2">
                          <TopicEditForm action={editTopicAction.bind(null, post.id)} title={post.title} hook={post.hook} clientNote={topicNote} />
                        </div>
                      </details>
                    </div>
                  );
                }
                if (post.status === "approved") {
                  return <ActionForm action={makeVideoAction.bind(null, post.id)} label="Create video" pendingLabel="Starting…" confirmSpend={!isMockHeygen()} variant="outline" size="sm" />;
                }
                if (latest && canOfferRewriteAnyway(post)) {
                  return (
                    <div className="space-y-3">
                      {canRetryVideo(post) ? (
                        <ActionButton action={retryVideoAction.bind(null, post.id)} label="Try video again" pendingLabel="Saving…" variant="outline" size="sm" />
                      ) : null}
                      <RewriteWithAi action={rewriteAnyway.bind(null, latest.id)} clientNote={noteFor(post.id, "script_change")} />
                    </div>
                  );
                }
                return latest && canRunChecks(post.scripts, post) ? (
                  <ActionButton action={checkScript.bind(null, latest.id)} label="Run checks" pendingLabel="Checking…" variant="outline" size="sm" />
                ) : null;
              }}
            />
          </>
        ) : (
          <p className="text-muted-foreground text-sm">No content planned yet.</p>
        )}
      </CardContent>
    </Card>
  );
}
