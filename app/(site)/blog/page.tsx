import { pageMetadata } from "@/lib/site/page-meta";
import View from "./view";

// Not indexed until the first articles exist (12 Dec 2026): the page only shows "coming soon" cards.
export const metadata = { ...pageMetadata("/blog"), robots: { index: false, follow: true } };

export default function Page() {
  return <View />;
}
