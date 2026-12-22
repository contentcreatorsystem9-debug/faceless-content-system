"use client";

import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { createUploadAction, startUploadAction, uploadBackgroundPhotoLinkAction } from "@/app/(app)/admin/upload/actions";
import { BackgroundChoice } from "@/components/background-choice";
import type { StudioBackground } from "@/lib/studio-background";
import { isStudioTemplate } from "@/lib/templates";
import { PersonFields, TemplateChoice, type LookChoice } from "@/components/admin/template-choice";
import { ColourChoice } from "@/components/colour-choice";
import { Button } from "@/components/ui/button";

// A title and a video file. The file goes straight to storage (not through our server), with its
// own percent; then the edit starts.

function send(url: string, file: File, onPercent: (percent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.upload.onprogress = (event) => event.lengthComputable && onPercent(Math.round((event.loaded / event.total) * 100));
    request.onerror = () => reject(new Error("The connection broke while sending the file."));
    request.onload = () => {
      if (request.status < 300) return resolve();
      const tooBig = request.status === 413 || /maximum allowed size|too large/i.test(request.responseText);
      reject(new Error(tooBig ? "This file is bigger than the storage plan allows (50 MB on the free plan). Upgrade Supabase and raise the upload limit." : "Storage did not accept the file. Please try again."));
    };
    // The same body supabase-js sends to a signed upload link.
    const body = new FormData();
    body.append("cacheControl", "3600");
    body.append("", file);
    request.send(body);
  });
}

export function UploadForm({ maxMinutes }: { maxMinutes: number }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [look, setLook] = useState<LookChoice>("none");
  const [personName, setPersonName] = useState("");
  const [personRole, setPersonRole] = useState("");
  const [colour, setColour] = useState("");
  const [background, setBackground] = useState<StudioBackground | null>(null);
  const studio = look !== "none" && isStudioTemplate(look);
  const [percent, setPercent] = useState<number | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const busy = percent !== null;

  const submit = async () => {
    if (!file || !title.trim()) return setMessage({ ok: false, text: "Write a title and choose a video." });
    setMessage(null);
    setPercent(0);
    try {
      const ticket = await createUploadAction({ title, fileName: file.name, size: file.size, template: look, personName, personRole, colour, background: studio && background ? JSON.stringify(background) : "" });
      if (!ticket.ok) return setMessage({ ok: false, text: ticket.message });
      await send(ticket.url, file, setPercent);
      const started = await startUploadAction(ticket.id);
      setMessage({ ok: started.status === "ok", text: started.message });
      if (started.status === "ok") {
        setTitle("");
        setFile(null);
        if (input.current) input.current.value = "";
      }
      router.refresh();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "The upload failed. Please try again." });
      router.refresh();
    } finally {
      setPercent(null);
    }
  };

  return (
    <section className="bg-card space-y-3 rounded-2xl border p-4">
      <h2 className="font-medium">Upload a video</h2>
      <p className="text-muted-foreground text-sm">
        A person talking to the camera, up to {maxMinutes} minutes. Nothing is cut: captions, b-roll, cards, music and sounds are added.
      </p>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Title</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} disabled={busy} className="border-input bg-background w-full rounded-md border px-3 py-2" placeholder="e.g. My video 1" />
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Video file</span>
        <input ref={input} type="file" accept="video/*,.mkv" disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-sm" />
      </label>
      <TemplateChoice value={look} onChange={setLook} disabled={busy} />
      {look !== "none" ? <PersonFields name={personName} role={personRole} onName={setPersonName} onRole={setPersonRole} disabled={busy} /> : null}
      {look !== "none" ? <ColourChoice value={colour} onChange={setColour} disabled={busy} /> : null}
      {look !== "none" && studio ? <BackgroundChoice template={look} value={background} onChange={setBackground} photoLink={uploadBackgroundPhotoLinkAction} brandColour={colour} disabled={busy} /> : null}
      <Button type="button" onClick={submit} disabled={busy} className="w-full sm:w-auto">
        <Upload aria-hidden /> {busy ? `Uploading… ${percent}%` : "Upload and edit"}
      </Button>
      {busy ? (
        <div className="bg-muted h-2.5 overflow-hidden rounded-full" role="progressbar" aria-valuenow={percent ?? 0} aria-valuemin={0} aria-valuemax={100}>
          <div className="bg-primary h-full rounded-full transition-all" style={{ width: `${percent}%` }} />
        </div>
      ) : null}
      {message ? (
        <p role="status" className={message.ok ? "text-sm font-medium text-emerald-600" : "text-destructive text-sm"}>
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
