"use client";

import { Check } from "lucide-react";
import { useActionState, useState } from "react";
import { BackgroundChoice } from "@/components/background-choice";
import { ColourChoice } from "@/components/colour-choice";
import { announce } from "@/components/progress/announcer";
import { Button } from "@/components/ui/button";
import { IDLE_REVISION, type RevisionState } from "@/lib/qa/revision-form";
import type { StudioBackground } from "@/lib/studio-background";
import type { FaceSettings } from "@/lib/template-edit";
import { isStudioTemplate, VIDEO_TEMPLATES } from "@/lib/templates";

// Re-edit box → "Colour and background" (owner, 22 Dec 2026: "lime ki jagah koi aur colour"), every
// template, QA queue and Upload & Edit. Only THIS video is drawn again in the new colour, with the
// same clips, words and music; the client's own colour (Video template) stays as it is.

type Action = (prev: RevisionState, formData: FormData) => Promise<RevisionState>;

export function LookFix({ videoId, face, start }: { videoId: string; face: FaceSettings; start: Action }) {
  const saved = face.look;
  const [colour, setColour] = useState(saved.colour ?? "");
  const [background, setBackground] = useState<StudioBackground | null>(saved.background);
  const [, action, applying] = useActionState(async (previous: RevisionState, formData: FormData) => {
    const result = await start(previous, formData);
    announce({ tone: result.status === "ok" ? "done" : "failed", title: result.status === "ok" ? "Colours applied" : "Not applied", text: result.message });
    return result;
  }, IDLE_REVISION);
  const studio = isStudioTemplate(face.template);
  const changed = colour !== (saved.colour ?? "") || (studio && JSON.stringify(background) !== JSON.stringify(saved.background));

  return (
    <form action={action} className="space-y-3 rounded-lg border p-3" aria-busy={applying}>
      <div>
        <h4 className="text-sm font-medium">{studio ? "Colour and background" : "Colour"}</h4>
        <p className="text-muted-foreground text-xs">
          This video is on {VIDEO_TEMPLATES[face.template].name}. Only this video changes: same clips, words and music, no AI and no HeyGen. The colour for the client&apos;s next videos is chosen in their Video template.
        </p>
      </div>
      <input type="hidden" name="video_id" value={videoId} />
      <input type="hidden" name="changes" value="[]" />
      <input type="hidden" name="comment" value="" />
      <input type="hidden" name="summary" value="New colours" />
      <input type="hidden" name="look_change" value="1" />
      <ColourChoice value={colour} onChange={setColour} disabled={applying} />
      {studio ? <BackgroundChoice template={face.template} value={background} onChange={setBackground} brandColour={colour} disabled={applying} /> : null}
      <Button type="submit" className="w-full" disabled={applying || !changed}>
        <Check aria-hidden /> {applying ? "Applying…" : "Apply to video"}
      </Button>
    </form>
  );
}
