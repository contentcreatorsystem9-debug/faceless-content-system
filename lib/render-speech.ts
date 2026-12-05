import "server-only";
import { runClaudeTask } from "@/lib/claude";
import { heygenSpeech } from "@/lib/heygen-speech";
import { createPipelineStore } from "@/lib/qa/pipeline-store";
import type { RenderDeps } from "@/lib/render";

/**
 * RenderDeps.speech for every real render path (Make video, render-video task, Gate 3 and
 * Gate 5 re-renders): loads the brand and prepares what HeyGen says (lib/heygen-speech.ts).
 */
export function renderSpeech(): NonNullable<RenderDeps["speech"]> {
  return async (video, text) => {
    const gate = await createPipelineStore().getGateContext(video.id);
    if (!gate) throw new Error("the video has no brand to prepare the voice for");
    return heygenSpeech(text, gate.brand, (task, context) => runClaudeTask(task, context));
  };
}
