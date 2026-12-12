// The text of the Privacy policy and the Terms (pages /privacy and /terms).
// It describes how the app (the faceless content system) really handles data today. It has to be
// read by a lawyer before launch, and every promise here (for example "we delete on request")
// has to be one the team can keep. Update it when the product changes.

export type LegalSection = { heading: string; paragraphs?: string[]; bullets?: string[] };
export type LegalDoc = { title: string; updated: string; intro: string; sections: LegalSection[] };

export const privacy: LegalDoc = {
  title: "Privacy policy",
  updated: "2 December 2026",
  intro: "This explains what Twinly collects, why, who helps us handle it, and the choices you have. We keep it short and plain on purpose.",
  sections: [
    {
      heading: "What we collect",
      bullets: [
        "If you join the waitlist: your email address and the page you joined from.",
        "If you write to us: your name, your email and your message.",
        "If you use Twinly: your email to sign you in, your brand details and writing samples, your scripts and the videos we make for you.",
        "If you make a twin: your recording (your face and your voice) and your consent.",
        "Basic technical data: our hosting provider keeps ordinary server logs. We do not use advertising trackers.",
      ],
    },
    {
      heading: "Why we use it",
      bullets: [
        "To tell you when Twinly opens (waitlist).",
        "To answer your message.",
        "To make your twin, write in your voice, make and check your videos, and show them to you for approval.",
        "To keep the service safe and working, and to improve our quality checks.",
      ],
      paragraphs: ["We do not sell your data and we do not use your recording to make videos of anyone else."],
    },
    {
      heading: "Your face and voice",
      paragraphs: [
        "Your twin is made only from a recording you give us, after you give your consent, and after you confirm it is really you by recording a short consent statement with HeyGen, the company that builds the twin. We keep the recording in private storage and use it only to make your own videos.",
        "Nothing made from your face and voice goes out without your approval.",
      ],
    },
    {
      heading: "Who helps us handle it",
      paragraphs: ["We use these services to run Twinly. Each receives only what it needs:"],
      bullets: [
        "Hosting and database: Vercel and Supabase.",
        "Email: Resend.",
        "Twin and video creation: HeyGen receives your recording, to build your digital twin (face and voice), and the scripts it speaks.",
        "AI writing and quality checks: Groq or Anthropic receive your brand profile and scripts, and a few still frames from your recording and from each video, to check the face and the picture.",
        "Speech-to-text: Groq receives the audio of each finished video, to check the words.",
      ],
    },
    {
      heading: "How long we keep it",
      bullets: [
        "Waitlist emails: until we open and you choose otherwise, or until you ask us to remove it.",
        "Messages to us: for as long as we need them to help you.",
        "Your recording, twin and cloned voice: while you use Twinly. Ask us at any time and we delete them.",
      ],
    },
    {
      heading: "Your choices",
      bullets: [
        "Ask what we hold about you, ask us to correct it, or ask us to delete it.",
        "Ask us to delete your recording, your twin and your cloned voice at any time.",
        "Unsubscribe from our emails at any time.",
      ],
      paragraphs: ["To use any of these, write to us on the Contact page."],
    },
    {
      heading: "Children",
      paragraphs: ["Twinly is for adults running a profession or a business. It is not for children."],
    },
    {
      heading: "Changes",
      paragraphs: ["If we change this policy in a way that matters, we will tell you by email before it applies to you."],
    },
  ],
};

export const terms: LegalDoc = {
  title: "Terms of use",
  updated: "2 December 2026",
  intro: "These are the terms for joining the Twinly waitlist and, when we open, for using Twinly. By using the site you agree to them.",
  sections: [
    {
      heading: "What Twinly is",
      paragraphs: [
        "Twinly helps you show up on social media without filming every day. You give us one recording; we make an AI twin of you, write scripts in your voice, make short videos and check them before you see them.",
        "Some features, such as publishing to your networks and the weekly review, are not available yet. We say so on the site, and we may change or remove features as we build.",
      ],
    },
    {
      heading: "Early access and the waitlist",
      paragraphs: ["Joining the waitlist is free and creates no obligation for you or for us. We will announce plans and prices before you pay anything."],
    },
    {
      heading: "Your recording and your twin",
      bullets: [
        "You may make a twin only of yourself, from a recording of yourself, and you confirm that by recording HeyGen's short consent statement yourself.",
        "You must not use someone else's face or voice, or anything you have no right to use.",
        "Every video of you waits for your approval before it goes out. You are responsible for what you choose to publish.",
        "You can ask us to delete your recording, your twin and your cloned voice at any time.",
      ],
    },
    {
      heading: "What belongs to whom",
      paragraphs: ["Your recording, your brand details and the videos and scripts we make for you belong to you. You allow us to use them to run the service for you, and nothing more."],
    },
    {
      heading: "Using Twinly responsibly",
      bullets: [
        "Do not use Twinly for anything unlawful, misleading, hateful or harmful, or to claim results or credentials you do not have.",
        "Health, legal and money content must be accurate and carry the warnings your profession requires. Our checks help but do not replace your own judgement.",
        "Videos made with Twinly are AI-generated, and may be labelled that way.",
      ],
    },
    {
      heading: "Plans, payment and cancelling",
      paragraphs: ["When we open, we will publish each plan, its price, its currency and its refund and cancellation terms before you pay. A video counts toward your plan only when it is delivered to you."],
    },
    {
      heading: "Our responsibility",
      paragraphs: [
        "We work hard on quality, but AI can make mistakes, and we cannot promise any particular result for your business. We are not liable for indirect or business losses. Nothing here limits rights you have by law that cannot be limited.",
      ],
    },
    {
      heading: "Changes and contact",
      paragraphs: ["We may update these terms and will tell you by email before a change that matters applies to you. Questions? Use the Contact page."],
    },
  ],
};
