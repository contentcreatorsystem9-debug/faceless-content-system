"use client";
import { FaceRules } from "@/components/site/EarlyAccessSections";
import { CTASection } from "@/components/site/Footer";

// Menu: Resources → Safety & consent. The same "Your face, your rules" section as on the early-access page.
const Page = () => (
  <>
    <div className="pt-8"><FaceRules /></div>
    <CTASection />
  </>
);
export default Page;
