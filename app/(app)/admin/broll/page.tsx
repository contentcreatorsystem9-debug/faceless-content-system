import Link from "next/link";
import { AdminPage } from "@/components/admin/admin-page";
import { Card, CardContent } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth";
import { listWaitingReviews } from "@/lib/broll-review-store";
import { isTemplateId, VIDEO_TEMPLATES } from "@/lib/templates";

// Admin → Choose B-roll (owner, 7 Dec 2026): videos of clients with a template wait here after the
// audio check, BEFORE the edit (the QA queue is after the edit). Oldest first.

export default function BrollPage() {
  return (
    <AdminPage
      title="Choose B-roll"
      description="Videos on a template wait here before the edit. Open one, pick a clip or photo for each part (or None for a design), then press Make the edit."
    >
      <WaitingList />
    </AdminPage>
  );
}

async function WaitingList() {
  await requireAdmin();
  const waiting = await listWaitingReviews();
  if (waiting.length === 0) {
    return <p className="text-muted-foreground text-sm">Nothing is waiting. Videos for clients with a template show up here after their audio check.</p>;
  }
  return (
    <Card>
      <CardContent>
        <ul className="divide-border divide-y text-sm">
          {waiting.map((item) => (
            <li key={item.videoId} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <Link href={`/admin/broll/${item.videoId}`} className="font-medium underline">
                  {item.post}
                </Link>
                <p className="text-muted-foreground text-xs">
                  {item.client} · {isTemplateId(item.template) ? VIDEO_TEMPLATES[item.template].name : item.template} · {item.parts} parts
                </p>
              </div>
              <span className="text-muted-foreground text-xs">waiting since {new Date(item.since).toISOString().slice(0, 16).replace("T", " ")}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
