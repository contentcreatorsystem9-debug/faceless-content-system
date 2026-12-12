"use client";
import { FAQ } from "@/components/site/FeaturePage";
import { EAHero, JoinBand } from "@/components/site/EarlyAccessSections";
import { HowItWorks, TrustAndSafety, WhoIsItFor } from "@/components/site/Sections";
import { HOME_FAQ } from "@/lib/site/home-faq";

// The waitlist page uses the same sections as the home page, so nothing is said twice in two ways.
const WAITLIST_FAQ = [
  { q: "When do you open?", a: "We are opening in stages. Everyone on the waitlist hears from us the day we open, and prices are announced before you pay anything." },
  ...HOME_FAQ,
  { q: "What do the plans cost?", a: "Prices are announced before you pay anything, with currency and tax shown clearly." },
];

function EarlyAccess() {
  return (
    <>
      <EAHero />
      <HowItWorks />
      <WhoIsItFor />
      <TrustAndSafety />
      <div id="faq" className="scroll-mt-24"><FAQ title="Questions? Answers." items={WAITLIST_FAQ} /></div>
      <JoinBand title="Record one short clip. Get videos of yourself every day." />
    </>
  );
}

const Page = EarlyAccess;
export default Page;
