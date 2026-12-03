"use client";
import { SimplePage } from "@/components/site/SimplePage";
import { Reveal } from "@/components/site/motion";
import { scenes } from "@/lib/site/media";


const posts = [
  { tag: "Consistency", t: "Why two quiet weeks cost you more than you think", m: "5 min" },
  { tag: "Video", t: "How to record the perfect one-minute twin clip", m: "4 min" },
  { tag: "LinkedIn", t: "Hooks that make people stop scrolling", m: "6 min" },
  { tag: "Strategy", t: "Your calendar is your strategy", m: "3 min" },
  { tag: "Doctors", t: "Turning patient questions into a month of posts", m: "5 min" },
  { tag: "Real estate", t: "Every listing on video, without a camera crew", m: "4 min" },
];

function Blog() {
  return (
    <SimplePage eyebrow="Blog" title="Guides on showing up." intro="Short, practical reads on posting consistently, filming less and growing the audience that buys from you. Our first guides are coming soon.">
      <div className="grid gap-5 md:grid-cols-3">
        {posts.map((p, i) => (
          <Reveal key={p.t} delay={i * 80} className="group overflow-hidden rounded-3xl border bg-card shadow-card transition-transform hover:-translate-y-1">
            <div className="h-44 overflow-hidden"><img src={scenes[i % scenes.length]!.poster} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105" /></div>
            <div className="p-5"><div className="text-xs font-semibold text-primary">{p.tag} · {p.m}</div><h2 className="mt-2 text-lg font-bold leading-snug">{p.t}</h2></div>
          </Reveal>
        ))}
      </div>
    </SimplePage>
  );
}

const Page = Blog;
export default Page;
