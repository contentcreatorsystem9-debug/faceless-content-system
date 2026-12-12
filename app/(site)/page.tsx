import type { Metadata } from "next";
import { CTASection } from "@/components/site/Footer";
import { FinishedVideos, Hero, HomeFAQ, HowItWorks, Plans, SoundFamiliar, TrustAndSafety, TwinPicture, WhatYouGet, WhoIsItFor } from "@/components/site/Sections";
import { HOME_FAQ } from "@/lib/site/home-faq";
import { siteName, siteUrl } from "@/lib/site/page-meta";

export const metadata: Metadata = { alternates: { canonical: "/" } };

// What Google reads about the site (12 Dec 2026, before launch): who we are, the site itself, and
// the home FAQ (the same questions the page shows). "<" is escaped as the Next.js JSON-LD guide says.
const structuredData = [
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: siteName,
    url: siteUrl,
    logo: `${siteUrl}/favicon.svg`,
    description:
      "A done-for-you video service for doctors, real estate agents, coaches and other experts: record one short clip once, and get videos of yourself every day.",
  },
  { "@context": "https://schema.org", "@type": "WebSite", name: siteName, url: siteUrl },
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: HOME_FAQ.map((item) => ({ "@type": "Question", name: item.q, acceptedAnswer: { "@type": "Answer", text: item.a } })),
  },
];

// Order from "Landing Page Copy v2" (Dec 2026): Hero → Sound familiar? → How it works → What you
// get → Who is it for? → Trust & safety → Plans → FAQ → final call to action.
export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, "\\u003c") }} />
      <Hero />
      <TwinPicture />
      <SoundFamiliar />
      <HowItWorks />
      <FinishedVideos />
      <WhatYouGet />
      <WhoIsItFor />
      <TrustAndSafety />
      <Plans />
      <HomeFAQ />
      <CTASection
        title="Stop letting camera shyness, a busy schedule, or no studio stop you."
        body="Record one short clip. Get videos of yourself every day."
        note="Join the waitlist and hear first when we open."
      />
    </>
  );
}
