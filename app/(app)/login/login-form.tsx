"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sendMagicLink, signInWithGoogle, type LoginState } from "./actions";

export function LoginForm({
  next,
  initialError,
  googleEnabled,
}: {
  next: string;
  initialError?: string;
  googleEnabled: boolean;
}) {
  const initialState: LoginState = initialError
    ? { status: "error", message: initialError }
    : { status: "idle", message: "" };
  const [state, formAction, pending] = useActionState(sendMagicLink, initialState);

  if (state.status === "sent") {
    return (
      <div className="login-sent space-y-3 text-center" role="status">
        <p className="text-lg font-semibold">Check your email</p>
        <div className="space-y-2 text-sm leading-6">
          <p className="text-muted-foreground">We sent a login link to</p>
          <p className="bg-accent text-accent-foreground mx-auto w-fit max-w-full break-all rounded-full border border-[var(--brand-blue)] px-4 py-1.5 font-medium">
            {state.email}
          </p>
          <p className="text-muted-foreground">Open it on this device. It works once.</p>
        </div>
        <a href="/login" className="text-primary text-sm underline underline-offset-4">
          Use a different email
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <form action={formAction} className="space-y-3">
        <input type="hidden" name="next" value={next} />
        <div className="space-y-1.5">
          <Label htmlFor="email" className="text-sm">Email address</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required placeholder="you@example.com" className="h-12 rounded-full bg-background px-5 text-sm" />
        </div>
        <Button type="submit" className="h-12 w-full rounded-full" size="lg" disabled={pending}>
          {pending ? "Sending secure link…" : "Send login link"}
        </Button>
      </form>

      {googleEnabled && (
        <form action={signInWithGoogle}>
          <input type="hidden" name="next" value={next} />
          <Button type="submit" variant="outline" className="h-12 w-full rounded-full" size="lg">
            Continue with Google
          </Button>
        </form>
      )}

      {state.status === "error" && (
        <p role="alert" className="border-destructive/30 bg-destructive/10 text-destructive rounded-xl border px-3 py-2 text-sm">
          {state.message}
        </p>
      )}
    </div>
  );
}
