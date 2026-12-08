import { redirect } from "next/navigation";

// Was a second copy of the Videos list (removed 9 Dec 2026); old links still land on Videos.
export default function OldLibraryPage() {
  redirect("/dashboard/videos");
}
