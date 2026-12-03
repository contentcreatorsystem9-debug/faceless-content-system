import { LogOut } from "lucide-react";
import { signOut } from "@/app/(app)/actions/auth";

/** One "Log out" button for the admin and client headers. */
export function SignOutButton() {
  return (
    <form action={signOut}>
      <button
        type="submit"
        className="text-muted-foreground hover:bg-muted hover:text-foreground flex items-center gap-1.5 rounded-xl border border-white/10 px-3 py-2 text-xs transition"
      >
        <LogOut className="size-3.5" /> Log out
      </button>
    </form>
  );
}
