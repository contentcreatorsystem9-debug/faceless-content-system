"use client";
import { CTASection } from "@/components/site/Footer";
import { EveryNetwork, FeatureCards, FieldTabs, Hero, LearnsAndRuns, NeverDark, OneTake, Problems, SettingsCarousel } from "@/components/site/Sections";


function Index() {
  return (
    <>
      <Hero />
      <FeatureCards />
      <OneTake />
      <LearnsAndRuns />
      <Problems />
      <NeverDark />
      <EveryNetwork />
      <FieldTabs />
      <SettingsCarousel />
      <CTASection />
    </>
  );
}

const Page = Index;
export default Page;
