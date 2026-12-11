"use client";
import { CTASection } from "@/components/site/Footer";
import { FinishedVideos, Hero, HomeFAQ, HowItWorks, Plans, SoundFamiliar, TrustAndSafety, TwinPicture, WhatYouGet, WhoIsItFor } from "@/components/site/Sections";

// Order from "Landing Page Copy v2" (Dec 2026): Hero → Sound familiar? → How it works → What you
// get → Who is it for? → Trust & safety → Plans → FAQ → final call to action.
function Index() {
  return (
    <>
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

const Page = Index;
export default Page;
