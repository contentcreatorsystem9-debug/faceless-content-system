import { notFound } from "next/navigation";
import { FieldPage } from "@/components/site/FieldPage";
import { fieldMetadata } from "@/lib/site/page-meta";
import { fields } from "@/lib/site/site-data";

export function generateStaticParams(): { field: string }[] {
  return fields.filter((f) => f.slug !== "real-estate-agents").map((f) => ({ field: f.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ field: string }> }) {
  const { field } = await params;
  return fieldMetadata(field);
}

export default async function Page({ params }: { params: Promise<{ field: string }> }) {
  const { field: slug } = await params;
  const field = fields.find((f) => f.slug === slug && f.slug !== "real-estate-agents");
  if (!field) notFound();
  return <FieldPage field={field} />;
}
