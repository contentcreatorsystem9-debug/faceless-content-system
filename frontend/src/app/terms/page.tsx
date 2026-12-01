import { LegalPage } from "@/components/site/LegalPage";
import { terms } from "@/lib/legal";
import { pageMetadata } from "@/lib/page-meta";

export const metadata = pageMetadata("/terms");

export default function Page() {
  return <LegalPage doc={terms} />;
}
