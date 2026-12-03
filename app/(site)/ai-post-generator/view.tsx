"use client";
import { FeaturePage } from "@/components/site/FeaturePage";
import { featureBySlug } from "@/lib/site/site-data";

const feature = featureBySlug("ai-post-generator");


const Page = () => <FeaturePage feature={feature} />;
export default Page;
