import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/admin-page";
import { ActionButton } from "@/components/admin/action-button";
import { PlanList } from "@/components/admin/plan-view";
import { TopicEditForm } from "@/components/admin/topic-edit-form";
import { listClientFeedback } from "@/lib/client-feedback-store";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getBrand } from "@/lib/brands";
import { timezoneFor } from "@/lib/posting-times";
import { listPosts } from "@/lib/posts";
import { editTopicAction, planNextFourWeeks, writeScript } from "../actions";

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
              timezone={timezoneFor(brand.audience_countries)}
              requests={Object.fromEntries(posts.map((post) => [post.id, noteFor(post.id, "plan_change") ?? noteFor(post.id, "script_change")]))}
              actions={(post) => {
                const topicNote = noteFor(post.id, "plan_change");
                const editTopic = (
                  <details open={Boolean(topicNote)} className="text-sm">
                    <summary className="text-primary cursor-pointer text-xs">Edit topic</summary>
                    <div className="mt-2">
                      <TopicEditForm action={editTopicAction.bind(null, post.id)} title={post.title} hook={post.hook} clientNote={topicNote} />
                    </div>
                  </details>
                );
                if (post.status === "planned" && post.scripts.length === 0) {
                  return (
                    <div className="space-y-3">
                      <ActionButton action={writeScript.bind(null, post.id)} label="Write script" pendingLabel="Writing…" variant="outline" size="sm" />
                      {editTopic}
                    </div>
                  );
                }
                // Script work (approve, rewrite, checks, Create video) lives on the Scripts tab only.
                return (
                  <div className="space-y-3">
                    <Link href={`/admin/clients/${brand.id}/scripts`} className="text-sm font-medium underline underline-offset-4">
                      Open in Scripts →
                    </Link>
                    {post.status === "script_review" ? editTopic : null}
                  </div>
                );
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
