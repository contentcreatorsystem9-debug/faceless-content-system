import { LegalPage } from "@/components/site/LegalPage";
import { privacy } from "@/lib/legal";
import { pageMetadata } from "@/lib/page-meta";

export const metadata = pageMetadata("/privacy");

export default function Page() {
  return <LegalPage doc={privacy} />;
}
