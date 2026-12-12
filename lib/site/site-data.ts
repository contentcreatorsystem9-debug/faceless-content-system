export type Feature = {
  slug: "ai-post-generator" | "ai-clone" | "content-autopilot" | "social-media-publishing" | "social-media-analytics" | "quality-checks";
  nav: string;
  /** Not built yet: shown with a "Soon" tag. */
  soon?: boolean;
  verb: string;
  short: string;
  title: [string, string];
  intro: string;
  steps: { title: string; body: string }[];
  faq: { q: string; a: string }[];
};

export const features: Feature[] = [
  {
    slug: "ai-post-generator", nav: "Scripts & captions", verb: "Writes", short: "Written from your brand profile and your writing.",
    title: ["Posts in your voice.", "Not a robot's."],
    intro: "Twinly learns how you sound from a short brand profile, three questions and a few samples of your writing, then drafts every post the way you would.",
    steps: [
      { title: "Tell it who you are", body: "A short brand profile: what you do, who you serve and the topics you want to be known for." },
      { title: "Show it how you sound", body: "Answer three questions about your tone and paste a few posts you're proud of." },
      { title: "Get a week of drafts", body: "Hooks, stories, tips and myth busts, each one written in your voice and ready to approve." },
    ],
    faq: [
      { q: "Will it sound like me?", a: "It writes from your own samples and keeps learning from every edit you make." },
      { q: "Can I edit posts?", a: "Every draft is yours to change before it goes out." },
    ],
  },
  {
    slug: "ai-clone", nav: "AI twin reels", verb: "Films", short: "Talking reels of you from one short clip.",
    title: ["Film once.", "Your twin does the rest."],
    intro: "Record one clip of about 2 minutes. Twinly builds your AI twin and films talking videos of you, in your language.",
    steps: [
      { title: "Record one clip", body: "On your phone, about 2 minutes of you talking about anything you like. We show you ideas of what to say as you go, and you watch it back before sending." },
      { title: "Set up your twin", body: "Our team checks your clip, then your twin is made, with your consent confirmed. You get a video style that fits your profession." },
      { title: "Approve your videos", body: "Your twin films each video with captions, and it is checked before you see it. Watch it, approve it or ask for a redo. Posting to your networks is coming soon." },
    ],
    faq: [
      { q: "How long are the videos?", a: "Vertical reels of up to about a minute, depending on your plan." },
      { q: "Can someone else make a twin of me?", a: "No. Before your twin is made, you confirm on camera that it is really you and that you agree." },
    ],
  },
  {
    slug: "content-autopilot", nav: "Content calendar", verb: "Plans", short: "Your next weeks planned, with your OK on every topic.",
    title: ["Your week,", "planned and kept full."],
    intro: "Twinly plans your next four weeks and writes each script in your voice. You stay in charge: every topic and script waits for your OK.",
    steps: [
      { title: "Pick your rhythm", body: "Choose how often you want to post and which days are off." },
      { title: "Your weeks are filled", body: "Topics and formats are mixed so your feed never feels repetitive." },
      { title: "Approve in one tap", body: "Topics and scripts wait for your OK. You can let trusted ones go ahead on their own later." },
    ],
    faq: [
      { q: "Can I turn it off?", a: "Any time. Your calendar stays, nothing new gets added." },
      { q: "Does it post on weekends?", a: "Only if you want it to." },
    ],
  },
  {
    slug: "social-media-publishing", nav: "Publishing & approvals", soon: true, verb: "Publishes", short: "Auto-posting to six networks, with your approval.",
    title: ["One post.", "Every network."],
    intro: "Twinly will publish to LinkedIn, Instagram, Facebook Pages, X, TikTok and YouTube Shorts. Each post gets its own version for every network, shaped for how people read there. Coming soon: until then you get the finished video and captions to post yourself.",
    steps: [
      { title: "Connect your accounts", body: "Link the networks you use. It takes a minute." },
      { title: "One post, five versions", body: "Length, hashtags and format adapt to each network automatically." },
      { title: "Posted at the right hour", body: "Each post goes out at the time it planned for it." },
    ],
    faq: [
      { q: "Would rather post myself?", a: "Today that is how it works: you get the finished video and a caption for each network, ready to post." },
      { q: "Which networks?", a: "LinkedIn, Instagram, Facebook Pages, X, TikTok and YouTube Shorts." },
    ],
  },
  {
    slug: "social-media-analytics", nav: "Analytics & weekly review", soon: true, verb: "Learns", short: "It learns from your numbers every week.",
    title: ["Better", "every week."],
    intro: "Coming soon. Once five posts have numbers, a weekly review will read what landed and what didn't, then tune next week on its own.",
    steps: [
      { title: "Reads your numbers", body: "Reach, saves, comments and clicks from every network in one place." },
      { title: "Sunday review", body: "Topics that landed come up more often. Ones that didn't, less." },
      { title: "Tunes the plan", body: "Formats, openings and posting hours shift to what works for you." },
    ],
    faq: [
      { q: "Do I need to read reports?", a: "No. You'll see a short note in chat when something changed." },
      { q: "How soon does it learn?", a: "After five posts have three days of numbers." },
    ],
  },
  {
    slug: "quality-checks", nav: "Quality checks", verb: "Checks", short: "Six checks, and a person, before anything reaches you.",
    title: ["Checked before", "it reaches you."],
    intro: "Every reel goes through our quality checks first: the script, how names are said, the sound, the file, how real your twin looks, and a final look from a person when it matters.",
    steps: [
      { title: "The script is checked", body: "Hook, call to action, made-up facts, risky claims and banned words are checked against your brand profile before a single frame is made." },
      { title: "Names are said right", body: "Your name, your clinic or firm and any tricky word are checked by ear after the twin speaks. A wrong one is fixed once, automatically." },
      { title: "The picture and sound are checked", body: "Loudness, silences, captions, black frames and freezes, and whether your face looks natural all the way through." },
      { title: "A person has the last word", body: "When a reel is new, or a check was not fully sure, someone on our team watches it before you do. You only ever see reels that passed." },
    ],
    faq: [
      { q: "What if a reel fails a check?", a: "We fix it once automatically. If it still fails, our team looks at it. You are never charged for our mistakes." },
      { q: "Do I see the failed ones?", a: "No. You only see reels that passed." },
    ],
  },
];

export const featureBySlug = (slug: Feature["slug"]) => features.find((f) => f.slug === slug)!;

export type Platform = { slug: string; name: string; tagline: string; format: string; tips: string[] };
export const platforms: Platform[] = [
  { slug: "linkedin", name: "LinkedIn", tagline: "Be the expert your network thinks of first.", format: "Text posts, carousels and native video", tips: ["Hooks in the first two lines", "Stories that end in a lesson", "Twin videos up to 60s"] },
  { slug: "instagram", name: "Instagram", tagline: "Reels of you, every day, without filming.", format: "Reels, carousels and captions", tips: ["Vertical twin Reels", "Captions with word highlights", "Hashtags tuned per post"] },
  { slug: "facebook", name: "Facebook", tagline: "Keep your Page alive for the people who already know you.", format: "Page posts and video", tips: ["Longer, warmer captions", "Local audience timing", "Video posts from your twin"] },
  { slug: "x", name: "X", tagline: "Short, sharp and on time.", format: "Posts and threads", tips: ["Cut to 280 characters", "Threads from long posts", "Peak-hour timing"] },
  { slug: "youtube-shorts", name: "YouTube Shorts", tagline: "Shorts of you, every day, without filming.", format: "Vertical video up to 60 seconds", tips: ["Vertical twin Shorts", "Captions with word highlights", "Titles and descriptions per video"] },
  { slug: "tiktok", name: "TikTok", tagline: "Show up on the For You page without a ring light.", format: "Vertical video", tips: ["Fast hooks in 2 seconds", "Bold captions", "Trend-friendly lengths"] },
];

export type Field = { slug: string; name: string; headline: string; body: string; scene: string; topics: { kind: string; title: string }[] };
export const fields: Field[] = [
  { slug: "doctors", name: "Doctors", headline: "Answer the questions patients ask you every day, once, and let your twin say it to everyone.", body: "New patients feel they know you before they book.", scene: "p-doctor", topics: [{ kind: "Myth bust", title: "Three sunscreen myths I hear every week" }, { kind: "Patient guide", title: "Is that mole worth a check? The five signs I look for" }, { kind: "How-to", title: "What I tell patients in their twenties about retinol" }] },
  { slug: "lawyers", name: "Lawyers", headline: "Explain the law in plain words, and become the name people trust.", body: "Clients arrive already understanding how you work.", scene: "studio", topics: [{ kind: "Explainer", title: "What actually happens at a first consultation" }, { kind: "Myth bust", title: "Three things a verbal contract can't do" }, { kind: "Checklist", title: "Documents to bring before you sign a lease" }] },
  { slug: "coaches", name: "Coaches", headline: "Stop selling hours. Sell the outcome, every day, in your own voice.", body: "Your next client is already in your feed.", scene: "p-coach", topics: [{ kind: "Question", title: "The one question I ask every new client" }, { kind: "Framework", title: "My four steps for your first 90 days in a new role" }, { kind: "Story", title: "Ten years in: what I'd tell myself on day one" }] },
  { slug: "founders", name: "Founders", headline: "Build the company and the audience at the same time.", body: "Investors, hires and customers see you show up.", scene: "rooftop", topics: [{ kind: "Build in public", title: "What we shipped this week and why" }, { kind: "Lesson", title: "The hire I'd make first, again" }, { kind: "Opinion", title: "Why we said no to a big customer" }] },
  { slug: "agencies", name: "Agencies", headline: "Run content for many clients from one place, without a film crew.", body: "Every client gets their own twin, plan and approvals.", scene: "studio", topics: [{ kind: "Onboarding", title: "How a new client goes live in one week" }, { kind: "Results", title: "What a month of reels did for a clinic" }, { kind: "Process", title: "How we check every video before the client sees it" }] },
  { slug: "real-estate-agents", name: "Real estate", headline: "Listing photos become property videos your twin presents.", body: "Sellers pick the agent they've already seen.", scene: "p-realestate", topics: [{ kind: "Listing", title: "Walk through this 3-bed with a garden view" }, { kind: "Market", title: "What sold on our street this month" }, { kind: "Buyer guide", title: "Five questions to ask at a viewing" }] },
];

/** "Who is it for?" on the home page (Landing Page Copy v2, Dec 2026). `to` = the field's own page, when it has one. */
export type UseCase = { name: string; idea: string; to?: string; params?: Record<string, string>; /** idea is a description, not a video title (no quotes) */ plain?: boolean };
const forField = (field: string) => ({ to: "/for/$field", params: { field } });
export const useCases: UseCase[] = [
  { name: "Real estate agents", idea: "Take a quick tour of this 3-bed home with a garden view.", to: "/real-estate-agents" },
  { name: "Doctors and clinics", idea: "3 signs you should see a doctor about that cough.", ...forField("doctors") },
  { name: "Dentists", idea: "How often should you really change your toothbrush?" },
  { name: "Lawyers", idea: "What to do in the first 24 hours after a car accident.", ...forField("lawyers") },
  { name: "Coaches and consultants", idea: "The one question I ask every new client.", ...forField("coaches") },
  { name: "Financial advisors", idea: "3 money mistakes people make in their 30s." },
  { name: "Insurance agents", idea: "Do you really need life insurance if you're single?" },
  { name: "Gym and fitness trainers", idea: "A 10-minute workout you can do at home." },
  { name: "Nutritionists and dietitians", idea: "Healthy snacks to keep in your office drawer." },
  { name: "Restaurants and cafes", idea: "Meet the chef: the story behind our most-loved dish." },
  { name: "Ecommerce founders", idea: "Why I started my brand, and what makes it different." },
  { name: "Educators and tutors", idea: "The easiest way to remember this exam topic." },
  { name: "Salons and beauty", idea: "3 hair care tips for dry winter weather." },
  { name: "Accountants and tax advisors", idea: "5 things to prepare before tax season." },
  { name: "Interior designers and architects", idea: "Small living room? Try these 3 space-saving ideas." },
  { name: "Founders and business owners", idea: "The biggest lesson I learned building my company.", ...forField("founders") },
  { name: "Agencies", idea: "Manage videos for many clients in one place, each with their own AI twin.", plain: true, ...forField("agencies") },
];

/**
 * The plans (Creator, Pro, Agency; the limits match the app: lib/plans.ts). Prices are not
 * decided yet, so none is shown. Do not add numbers until they are. Used by /pricing and the home page.
 */
export const plans = [
  { name: "Creator", desc: "For one expert getting started.", items: ["8 twin videos a month", "Up to 45 seconds each", "1 twin", "1 free redo per video", "Scripts and captions in your voice", "Quality checks on every video"] },
  { name: "Pro", desc: "For showing up every day.", items: ["16 twin videos a month", "Up to 60 seconds each", "1 twin", "1 free redo per video", "Content calendar for your next weeks", "Quality checks on every video"], featured: true },
  { name: "Agency", desc: "For teams and agencies.", items: ["40 twin videos a month", "Up to 60 seconds each", "Up to 5 clients, each with their own twin", "1 free redo per video", "Everything in Pro", "Quality checks on every video"] },
];
