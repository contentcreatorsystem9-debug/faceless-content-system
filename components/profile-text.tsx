// The brand profile as headings and lists, the same for the client (Your brand) and the team
// (Admin → client → Profile), so the team sees exactly what the client reads.

/** **bold** inside a line, as React elements (never HTML from the text). */
function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/).map((part, i) => (part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong> : part));
}

/**
 * The profile is written in simple Markdown (## headings, - points, **bold**). Clients see it as
 * headings and bullet lists, not raw symbols. Anything else stays a plain paragraph.
 */
export function ProfileText({ markdown }: { markdown: string }) {
  const blocks: { kind: "h" | "p" | "ul"; lines: string[] }[] = [];
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const last = blocks[blocks.length - 1];
    if (/^#{1,6}\s/.test(line)) blocks.push({ kind: "h", lines: [line.replace(/^#{1,6}\s+/, "")] });
    else if (/^[-*]\s/.test(line)) {
      if (last?.kind === "ul") last.lines.push(line.replace(/^[-*]\s+/, ""));
      else blocks.push({ kind: "ul", lines: [line.replace(/^[-*]\s+/, "")] });
    } else blocks.push({ kind: "p", lines: [line] });
  }
  return (
    <>
      {blocks.map((block, i) =>
        block.kind === "h" ? (
          <h3 key={i} className="pt-1 text-base font-semibold first:pt-0">{inline(block.lines[0])}</h3>
        ) : block.kind === "ul" ? (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {block.lines.map((item, j) => <li key={j}>{inline(item)}</li>)}
          </ul>
        ) : (
          <p key={i}>{inline(block.lines[0])}</p>
        ),
      )}
    </>
  );
}
