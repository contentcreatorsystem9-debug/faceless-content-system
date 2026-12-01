import { pageMetadata } from "@/lib/page-meta";
import View from "./view";

export const metadata = pageMetadata("/blog");

export default function Page() {
  return <View />;
}
