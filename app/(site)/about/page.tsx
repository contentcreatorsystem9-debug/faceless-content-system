import { pageMetadata } from "@/lib/site/page-meta";
import View from "./view";

export const metadata = pageMetadata("/about");

export default function Page() {
  return <View />;
}
