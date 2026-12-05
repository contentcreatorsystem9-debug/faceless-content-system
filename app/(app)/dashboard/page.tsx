import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, CalendarDays, CheckCircle2, Clapperboard, FileText, ShieldCheck, Sparkles, Video } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { ProductionNow } from "@/components/progress/production-now";
import { customerStatus, getCustomerWorkspace, latestCustomerScript } from "@/lib/customer-dashboard";
import { brandStep } from "@/lib/customer-onboarding";

export const metadata: Metadata = { title: "Overview · Creator Tool" };

export default function DashboardPage() {
  return <Suspense fallback={<p className="text-muted-foreground text-sm">Loading your workspace…</p>}><HomeContent /></Suspense>;
}

async function HomeContent() {
  const workspace = await getCustomerWorkspace();
  if (!workspace.brand) return <EmptyWorkspace />;
  const needsReview = workspace.posts.filter((post) => post.status === "script_review").length;
  const readyVideos = workspace.videos.filter((video) => video.status === "ready").length;
  const inProgress = workspace.videos.filter((video) => ["queued", "rendering", "audio_qa", "editing", "final_qa", "team_review"].includes(video.status)).length;
  const consentLabel = workspace.consent?.admin_status === "approved" ? "Approved" : workspace.consent?.admin_status === "rejected" ? "Needs update" : workspace.consent ? "In progress" : "Not started";
  const upcoming = workspace.posts.filter((post) => post.status !== "skipped").slice(0, 5);

  const step = brandStep(workspace.brand);
  return <div className="space-y-6">
    {workspace.preview ? <PreviewNotice /> : null}
    {step === "form" || step === "review_profile" ? <BrandStepCard step={step} /> : null}
    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end"><div><p className="text-primary text-xs font-semibold tracking-[0.18em] uppercase">Client workspace</p><h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Welcome back, {workspace.brand.name}</h1><p className="text-muted-foreground mt-2 max-w-xl">Your content plan, scripts and finished videos — all in one calm place.</p></div><Link href="/dashboard/calendar" className={buttonVariants({ size: "lg" })}><CalendarDays className="size-4" /> View content plan</Link></div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Stat icon={CalendarDays} label="Planned posts" value={String(workspace.posts.length)} note="in your content plan" /><Stat icon={FileText} label="Scripts to review" value={String(needsReview)} note={needsReview ? "Your input is needed" : "Nothing waiting"} accent={needsReview > 0} /><Stat icon={Video} label="Videos ready" value={String(readyVideos)} note="ready to watch or download" /><Stat icon={ShieldCheck} label="Consent & twin" value={consentLabel} note="setup progress" /></div>
    <ProductionNow posts={workspace.posts} audience="client" />
    <div className="grid gap-5 xl:grid-cols-[1.45fr_0.85fr]">
      <Card><CardHeader className="flex flex-row items-start justify-between gap-4 border-b border-white/10"><div><CardTitle>Upcoming content</CardTitle><p className="text-muted-foreground mt-1 text-sm">What is coming up next for your audience.</p></div><Link href="/dashboard/calendar" className="text-primary text-xs font-medium hover:underline">View all</Link></CardHeader><CardContent className="p-0"><div className="divide-y divide-white/10">{upcoming.map((post) => <div key={post.id} className="flex items-center gap-4 px-5 py-4"><div className="flex size-10 shrink-0 flex-col items-center justify-center rounded-xl bg-white/[0.05] text-center"><span className="text-[10px] text-primary">{new Date(post.scheduled_for).toLocaleDateString("en-GB", { month: "short" })}</span><span className="text-sm font-semibold">{new Date(post.scheduled_for).getDate()}</span></div><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{post.title}</p><p className="text-muted-foreground mt-1 truncate text-xs">{post.pillar ?? "General"} · {latestCustomerScript(post) ? "Script available" : "Being prepared"}</p></div><span className="hidden rounded-full border border-white/10 px-2.5 py-1 text-[11px] text-muted-foreground sm:inline-flex">{customerStatus(post.status)}</span></div>)}{upcoming.length === 0 ? <EmptyRow icon={CalendarDays} title="Your plan is being prepared" text="Your first content plan will appear here." href="/dashboard/calendar" label="Open calendar" /> : null}</div></CardContent></Card>
      <div className="space-y-5"><Card className="border-primary/25 bg-primary/[0.08]"><CardHeader><div className="flex items-center gap-2"><span className="flex size-8 items-center justify-center rounded-lg bg-primary/15 text-primary"><Sparkles className="size-4" /></span><CardTitle>Quick actions</CardTitle></div></CardHeader><CardContent className="grid gap-2"><QuickAction href="/dashboard/review" icon={Clapperboard} label="Review finished videos" /><QuickAction href="/dashboard/scripts" icon={FileText} label="Read your scripts" /><QuickAction href="/dashboard/consent" icon={ShieldCheck} label="Check twin setup" /></CardContent></Card><Card><CardHeader><CardTitle>Production status</CardTitle><p className="text-muted-foreground mt-1 text-sm">Your team is keeping things moving.</p></CardHeader><CardContent className="space-y-4"><ProgressLine label="Videos in production" value={inProgress} total={Math.max(inProgress + readyVideos, 1)} color="bg-[var(--brand-slate)]" /><ProgressLine label="Videos ready" value={readyVideos} total={Math.max(inProgress + readyVideos, 1)} color="bg-[var(--brand-blue)]" /></CardContent></Card></div>
    </div>
    <Card><CardHeader><CardTitle>Your next step</CardTitle></CardHeader><CardContent><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-start gap-3"><CheckCircle2 className="mt-0.5 size-5 text-emerald-400" /><div><p className="font-medium">{needsReview ? "Review your scripts" : readyVideos ? "Watch your finished videos" : "Your content system is ready"}</p><p className="text-muted-foreground mt-1 text-sm">{needsReview ? "A quick review helps us make every video sound like you." : readyVideos ? "Approve, request a redo, or download a finished video." : "Your team will update this space as production moves forward."}</p></div></div><Link href={needsReview ? "/dashboard/scripts" : readyVideos ? "/dashboard/review" : "/dashboard/calendar"} className={buttonVariants({ variant: "outline" })}>Continue <ArrowRight className="size-4" /></Link></div></CardContent></Card>
  </div>;
}

function BrandStepCard({ step }: { step: "form" | "review_profile" }) {
  const form = step === "form";
  return <Card className="border-primary/40 bg-primary/[0.08]"><CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-start gap-3"><span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary"><Sparkles className="size-5" /></span><div><p className="font-semibold">{form ? "Step 1: tell us about your brand" : "Your brand profile is ready"}</p><p className="text-muted-foreground mt-1 text-sm">{form ? "About 10 minutes. It teaches the AI how you talk." : "Read it, then approve it or tell us what to change."}</p></div></div><Link href="/dashboard/brand" className={buttonVariants({ size: "lg" })}>{form ? "Start" : "Review profile"} <ArrowRight className="size-4" /></Link></CardContent></Card>;
}

function Stat({ icon: Icon, label, value, note, accent = false }: { icon: typeof CalendarDays; label: string; value: string; note: string; accent?: boolean }) {
  return <Card className={accent ? "border-primary/35" : ""}><CardContent className="p-5"><div className="flex items-start justify-between gap-3"><div><p className="text-muted-foreground text-xs">{label}</p><p className="mt-2 text-2xl font-semibold tracking-tight">{value}</p><p className="text-muted-foreground mt-1 text-xs">{note}</p></div><span className={accent ? "flex size-9 items-center justify-center rounded-xl bg-primary/15 text-primary" : "text-muted-foreground flex size-9 items-center justify-center rounded-xl bg-white/[0.05]"}><Icon className="size-4" /></span></div></CardContent></Card>;
}

function QuickAction({ href, icon: Icon, label }: { href: string; icon: typeof FileText; label: string }) { return <Link href={href} className="group flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-3 text-sm transition hover:border-primary/40 hover:bg-primary/10"><Icon className="size-4 text-primary" /><span className="flex-1">{label}</span><ArrowRight className="size-4 text-muted-foreground transition group-hover:translate-x-0.5" /></Link>; }
function ProgressLine({ label, value, total, color }: { label: string; value: number; total: number; color: string }) { const percentage = Math.min(100, Math.round((value / total) * 100)); return <div><div className="flex justify-between text-xs"><span>{label}</span><span className="text-muted-foreground">{value}</span></div><div className="mt-2 h-2 rounded-full bg-white/[0.07]"><div className={`${color} h-2 rounded-full transition-all`} style={{ width: `${percentage}%` }} /></div></div>; }
function EmptyRow({ icon: Icon, title, text, href, label }: { icon: typeof CalendarDays; title: string; text: string; href: string; label: string }) { return <div className="flex flex-col items-center gap-2 px-5 py-12 text-center"><span className="flex size-11 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Icon className="size-5" /></span><p className="mt-1 font-medium">{title}</p><p className="text-muted-foreground text-sm">{text}</p><Link href={href} className="text-primary mt-1 text-sm hover:underline">{label} →</Link></div>; }
// "Exit preview" is a plain <a>, never next/link: a Link prefetches its target, and this route
// clears the preview cookie, so the preview ended right after the first page loaded.
function PreviewNotice() { return <div className="flex items-center justify-between gap-3 notice rounded-xl px-4 py-3 text-sm"><span><strong>Preview mode:</strong> You are viewing this client portal as an admin.</span><a href="/admin/preview/exit" className="shrink-0 text-xs underline">Exit preview</a></div>; }
function EmptyWorkspace() { return <Card className="mx-auto max-w-2xl"><CardContent className="flex flex-col items-center px-6 py-16 text-center"><span className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Sparkles className="size-6" /></span><h1 className="mt-5 text-2xl font-semibold">Your workspace is being set up</h1><p className="text-muted-foreground mt-2 max-w-md text-sm">Once your client account is connected, your content plan, scripts and videos will appear here.</p></CardContent></Card>; }
