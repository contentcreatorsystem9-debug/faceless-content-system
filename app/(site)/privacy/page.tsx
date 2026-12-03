import { LegalPage } from "@/components/site/LegalPage";
import { privacy } from "@/lib/site/legal";
import { pageMetadata } from "@/lib/site/page-meta";

export const metadata = pageMetadata("/privacy");

export default function Page() {
  return <LegalPage doc={privacy} />;
}
