"use client";
import { FAQ } from "@/components/site/FeaturePage";
import { CostCompare, EAHero, EA_FAQ, FaceRules, GlueSection, JoinBand, OneClipTimeline, WeekStrip } from "@/components/site/EarlyAccessSections";
import { FieldTabs, SettingsCarousel } from "@/components/site/Sections";


function EarlyAccess() {
  return (
    <>
      <EAHero />
      <OneClipTimeline />
      <JoinBand />
      <WeekStrip />
      <FieldTabs />
      <GlueSection />
      <SettingsCarousel />
      <FaceRules />
      <CostCompare />
      <div id="faq" className="scroll-mt-24"><FAQ items={EA_FAQ} /></div>
      <JoinBand />
    </>
  );
}

const Page = EarlyAccess;
export default Page;
