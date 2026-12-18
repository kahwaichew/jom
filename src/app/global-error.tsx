"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

/** Last-resort screen when the root layout itself fails. Replaces the whole page, so it brings its own html and body. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#F7FAEF", color: "#0E1F17", margin: 0 }}>
        <main style={{ maxWidth: 420, margin: "15vh auto", padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 22, fontWeight: 800 }}>Something went wrong</h1>
          <p style={{ color: "#5B6B60" }}>Jom hit an error. Your trips are safe. Please try again.</p>
          <button
            onClick={reset}
            style={{ marginTop: 16, height: 48, padding: "0 20px", borderRadius: 14, border: 0, background: "#C6F432", color: "#0E3B2E", fontWeight: 800 }}
          >
            Try again
          </button>
          {error.digest && <p style={{ marginTop: 16, fontFamily: "monospace", fontSize: 12, color: "#5B6B60" }}>Error {error.digest}</p>}
        </main>
      </body>
    </html>
  );
}
