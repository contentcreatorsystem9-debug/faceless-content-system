import { LiveProgress, type Watched } from "@/components/progress/live-progress";
import { ProgressSteps } from "@/components/progress/progress-steps";
import { videoProgress, type Audience } from "@/lib/progress";

/**
 * The videos being made right now, one progress bar each (at most three shown), kept up to date.
 * Finished ones are still watched, so the "ready" pop-up appears the moment one finishes.
 */
export function ProductionNow({ posts, audience }: { posts: { id: string; title: string; status: string }[]; audience: Audience }) {
  const rows = posts.flatMap((post) => {
    const progress = videoProgress(post.status, audience);
    return progress ? [{ post, progress }] : [];
  });
  const watched: Watched[] = rows.map(({ post, progress }) => ({ id: post.id, label: post.title, state: progress.state, headline: progress.headline }));
  const busy = rows.filter(({ progress }) => progress.state === "running" || progress.state === "waiting").slice(0, 3);
  return (
    <>
      {busy.length > 0 ? (
        <section className="space-y-3" aria-label="Being made now">
          <h2 className="text-lg font-semibold">Being made now</h2>
          {busy.map(({ post, progress }) => (
            <ProgressSteps key={post.id} title={post.title} progress={progress} />
          ))}
        </section>
      ) : null}
      <LiveProgress items={watched} />
    </>
  );
}
