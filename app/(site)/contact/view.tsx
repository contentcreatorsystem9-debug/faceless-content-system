"use client";
import { useState } from "react";
import { SimplePage } from "@/components/site/SimplePage";
import { submitForm } from "@/lib/site/forms";

const field = "mt-1.5 w-full rounded-2xl border bg-background px-4 outline-hidden focus:ring-3 focus:ring-ring/30";

export default function Contact() {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const [values, setValues] = useState({ name: "", email: "", message: "", website: "" });
  const set = (key: keyof typeof values) => (e: { target: { value: string } }) => setValues((v) => ({ ...v, [key]: e.target.value }));
  return (
    <SimplePage eyebrow="Contact" title="Talk to us." intro="Questions, partnerships or help with your twin. We answer as soon as we can.">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setState("sending");
          setError("");
          const result = await submitForm("contact", values);
          if (result.ok) setState("sent");
          else {
            setError(result.message);
            setState("idle");
          }
        }}
        className="mx-auto max-w-xl space-y-4 rounded-3xl border bg-card p-7 shadow-card"
      >
        {state === "sent" ? <p className="text-center font-semibold">Thanks, we got your message and will be in touch soon.</p> : (
          <>
            <label className="block text-sm font-medium">Name<input required maxLength={120} value={values.name} onChange={set("name")} className={`${field} h-12`} /></label>
            <label className="block text-sm font-medium">Email<input type="email" required maxLength={254} value={values.email} onChange={set("email")} className={`${field} h-12`} /></label>
            <label className="block text-sm font-medium">Message<textarea required rows={4} maxLength={5000} value={values.message} onChange={set("message")} className={`${field} p-4`} /></label>
            <input type="text" name="website" value={values.website} onChange={set("website")} tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" />
            {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
            <button type="submit" disabled={state === "sending"} className="w-full rounded-full bg-gradient-primary py-3 font-semibold text-primary-foreground shadow-glow disabled:opacity-70">{state === "sending" ? "Sending…" : "Send message"}</button>
          </>
        )}
      </form>
    </SimplePage>
  );
}
