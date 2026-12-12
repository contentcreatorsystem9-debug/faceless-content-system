// The home page FAQ: shown by HomeFAQ (components/site/Sections.tsx) and on /early-access, and sent
// to Google as FAQPage structured data (app/(site)/page.tsx). A plain module, so the server page
// can read it (a "use client" module only hands the server a reference, not the array).

export const HOME_FAQ = [
  { q: "Do I need to be good on camera?", a: "No. You record one short clip, once. After that, your AI twin makes the videos." },
  { q: "Do I need a studio or special equipment?", a: "No. Your phone is enough. We take care of the editing." },
  { q: "Will it really look and sound like me?", a: "Yes. Your AI twin is made from your own face and voice. Your scripts are written in your style." },
  { q: "Can a video be posted without my approval?", a: "No. You see every video first. You approve it or ask for a change." },
  { q: "Do you do it for me, or do I do it myself?", a: "Both. Our team prepares and checks every video, and you approve it. You stay in charge of what goes out." },
  { q: "Where can I post the videos?", a: "On LinkedIn, Instagram, Facebook, X, TikTok and YouTube Shorts. Today you get the finished video and a caption for each one, ready to post." },
  { q: "What happens to my recording if I leave?", a: "Ask us, and we delete your clip, your AI twin and your cloned voice." },
];
