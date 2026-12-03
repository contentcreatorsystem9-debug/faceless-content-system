import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { customerVideoState, getCustomerWorkspace } from "@/lib/customer-dashboard";

export const metadata: Metadata = { title: "Library · Creator Tool" };

export default function LibraryPage() {
  return <Suspense fallback={<p className="text-muted-foreground text-sm">Loading library…</p>}><LibraryContent /></Suspense>;
}

async function LibraryContent() {
  const { videos, posts } = await getCustomerWorkspace();
  // Audit fix 31: only videos the client approved. Ready-but-not-reviewed ones wait in Review.
  const approved = videos.filter((video) => customerVideoState(video) === "approved");
  const waiting = videos.filter((video) => customerVideoState(video) === "needs_review").length;
  return (
    <div className="space-y-6">
      <div>
        <p className="text-muted-foreground text-sm">Your finished content</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">Library</h1>
      </div>
      {waiting > 0 ? (
        <p className="text-sm">
          {waiting} finished {waiting === 1 ? "video is" : "videos are"} waiting for your review.{" "}
          <Link href="/dashboard/review" className="text-primary underline underline-offset-4">Review now</Link>
        </p>
      ) : null}
      {approved.length === 0 ? (
        <Card>
          <CardHeader><CardTitle>Your library is empty</CardTitle></CardHeader>
          <CardContent><p className="text-muted-foreground text-sm">Videos you approve will appear here with download links.</p></CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {approved.map((video) => (
            <Card key={video.id}>
              <CardHeader><CardTitle className="text-lg">{posts.find((post) => post.id === video.post_id)?.title ?? "Finished video"}</CardTitle></CardHeader>
              <CardContent className="flex gap-2">
                <Link href={`/api/dashboard/videos/${video.id}`} className={buttonVariants({ size: "sm", variant: "outline" })}>Watch</Link>
                <Link href={`/api/dashboard/videos/${video.id}?download=1`} className={buttonVariants({ size: "sm" })}>Download video</Link>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
