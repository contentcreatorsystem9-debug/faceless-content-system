"use client";
import { Check, X } from "lucide-react";
import { CTASection } from "@/components/site/Footer";
import { Reveal } from "@/components/site/motion";


const cols = ["Twinly", "By hand", "Scheduler", "Agency"];
const rows: [string, boolean[]][] = [
  ["Writes in your voice", [true, true, false, true]],
  ["Videos without filming", [true, false, false, false]],
  ["Plans your week", [true, false, false, true]],
  ["Posts to 6 networks (soon)", [true, false, true, true]],
  ["Learns from numbers (soon)", [true, false, false, true]],
  ["Checked before you see it", [true, false, false, true]],
];

function Compare() {
  return (
    <>
      <section className="relative px-4 pb-10 pt-16 text-center">
        <div className="pointer-events-none absolute inset-0 bg-glow" />
        <h1 className="relative animate-fade-up text-6xl font-extrabold tracking-display md:text-7xl">How Twinly compares.</h1>
        <p className="relative mt-4 text-lg text-muted-foreground">One tool instead of a camera, a writer, a scheduler and a spreadsheet.</p>
      </section>
      <Reveal className="mx-auto max-w-4xl px-4">
        <div className="overflow-x-auto rounded-3xl border bg-card shadow-card">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead><tr className="border-b">{["", ...cols].map((c, i) => <th key={c} className={`p-4 font-semibold ${i === 1 ? "text-primary" : ""}`}>{c}</th>)}</tr></thead>
            <tbody>
              {rows.map(([label, vals]) => (
                <tr key={label} className="border-b last:border-0">
                  <td className="p-4 font-medium">{label}</td>
                  {vals.map((v, i) => <td key={i} className={`p-4 ${i === 0 ? "bg-primary-soft/40" : ""}`}>{v ? <Check className="h-4 w-4 text-success" /> : <X className="h-4 w-4 text-muted-foreground" />}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Reveal>
      <CTASection />
    </>
  );
}

const Page = Compare;
export default Page;
