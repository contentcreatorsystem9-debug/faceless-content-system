import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { legacyAuthCallbackUrl } from "@/proxy";

describe("legacy auth links", () => {
  it("moves old root code links to the auth callback", () => {
    const request = new NextRequest("https://twinly.example/?code=one-time-code&type=magiclink");
    const url = legacyAuthCallbackUrl(request);
    expect(url?.pathname).toBe("/auth/callback");
    expect(url?.searchParams.get("code")).toBe("one-time-code");
    expect(url?.searchParams.get("type")).toBe("magiclink");
    expect(url?.searchParams.get("next")).toBe("/admin");
  });

  it("moves old token links and leaves ordinary home visits alone", () => {
    const tokenRequest = new NextRequest("https://twinly.example/?token_hash=token&type=invite");
    expect(legacyAuthCallbackUrl(tokenRequest)?.search).toContain("token_hash=token");
    expect(legacyAuthCallbackUrl(new NextRequest("https://twinly.example/"))).toBeNull();
    expect(legacyAuthCallbackUrl(new NextRequest("https://twinly.example/pricing?code=not-root"))).toBeNull();
  });
});
