import { LegalPage } from "@/components/site/LegalPage";
import { terms } from "@/lib/site/legal";
import { pageMetadata } from "@/lib/site/page-meta";

export const metadata = pageMetadata("/terms");

export default function Page() {
  return <LegalPage doc={terms} />;
}
