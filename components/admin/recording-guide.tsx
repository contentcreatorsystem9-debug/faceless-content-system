import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadRecordingGuide } from "@/lib/recording-guide";

/**
 * docs/RECORDING-GUIDE.md, shown on the consent pages (server component), with an example clip at
 * the top (owner, 12 Dec 2026): a raw phone recording from our team, no captions or edit, so the
 * client sees what a good clip looks like (upright, eye level, lit from the front, glasses fine).
 */
export function RecordingGuide() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Recording guide</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <RecordingExample />
        {loadRecordingGuide().map((section, i) => (
          <section key={i}>
            {section.heading && <h3 className="font-medium">{section.heading}</h3>}
            <ul className="text-muted-foreground list-disc pl-5">
              {section.lines.map((line, j) => (
                <li key={j}>{line}</li>
              ))}
            </ul>
          </section>
        ))}
      </CardContent>
    </Card>
  );
}

export function RecordingExample() {
  return (
    <div className="flex flex-col gap-4 rounded-xl border p-3 sm:flex-row">
      <video
        src="/videos/recording-example.mp4"
        poster="/images/recording-example.jpg"
        controls
        playsInline
        preload="none"
        className="aspect-[9/16] w-full max-w-[200px] shrink-0 self-center rounded-lg bg-black sm:self-start"
      />
      <div className="space-y-2">
        <p className="font-medium">Example: a good recording</p>
        <p className="text-muted-foreground">
          A raw clip from our team, filmed on a phone, with no edit. This is the kind of clip we need from you:
        </p>
        <ul className="text-muted-foreground list-disc space-y-1 pl-5">
          <li>Phone upright, at eye level, about an arm&apos;s length away</li>
          <li>Face lit from the front, calm background, nothing moving</li>
          <li>Looking at the lens and talking naturally, hands below the chin</li>
          <li>Glasses are fine: the eyes stay clearly visible</li>
        </ul>
        <p className="text-muted-foreground">The example is 20 seconds. Yours should be about 2 minutes, on any topic.</p>
      </div>
    </div>
  );
}
