import { pageMetadata } from "@/lib/page-meta";
import View from "./view";

export const metadata = pageMetadata("/about");

export default function Page() {
  return <View />;
}
