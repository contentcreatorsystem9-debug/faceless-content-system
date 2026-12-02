// Plain customer wording for consent and recording-check states. The client
// portal shows these instead of raw database values, internal admin notes or
// technical error messages (audit problem 10).

export function customerConsentStatus(adminStatus: string | null | undefined): { title: string; detail: string } {
  switch (adminStatus) {
    case "approved":
      return { title: "Approved", detail: "Your recording was approved. Your digital twin is being set up." };
    case "rejected":
      return {
        title: "New recording needed",
        detail: "This recording could not be used. The team will contact you about recording a new one.",
      };
    default:
      return { title: "Being reviewed", detail: "The team will review your recording after the automatic checks." };
  }
}

export function customerHeygenConsentStatus(status: string | null | undefined): string {
  switch (status) {
    case "accepted":
    case "completed":
      return "Confirmed";
    case "rejected":
    case "failed":
      return "Not confirmed. The team will contact you.";
    case null:
    case undefined:
    case "":
      return "Not started yet. You will get an email with a link when it is time.";
    default:
      return "Waiting for you. Open the link in the email we sent you.";
  }
}

/** Recording-check progress for the client: never the internal error text. */
export function customerClipCheckLine(status: string | null | undefined): string {
  switch (status) {
    case "pending":
      return "Waiting to start. This page updates by itself.";
    case "running":
      return "Checking your recording now (about a minute). This page updates by itself.";
    case "done":
      return "Done.";
    case "failed":
      return "The checks could not finish. Press “Run checks again”, or the team will look at it.";
    default:
      return "Not run yet.";
  }
}
