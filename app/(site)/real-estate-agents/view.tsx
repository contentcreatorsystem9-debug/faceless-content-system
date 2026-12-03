"use client";
import { FieldPage } from "@/components/site/FieldPage";
import { fields } from "@/lib/site/site-data";

const field = fields.find((f) => f.slug === "real-estate-agents")!;


const Page = () => <FieldPage field={field} />;
export default Page;
