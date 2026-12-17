"use client";

// Last-resort fallback for errors thrown in the root layout. It replaces the
// whole document, so it renders its own <html>/<body> and uses inline styles
// (globals.css may not have loaded).
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#f8fafc", color: "#0f172a" }}>
        <main role="alert" style={{ maxWidth: 480, margin: "0 auto", padding: "80px 16px", textAlign: "center" }}>
          <h1 style={{ fontSize: 20, margin: 0 }}>Something went wrong</h1>
          <p style={{ marginTop: 8, fontSize: 14, color: "#64748b" }}>
            Please try again. If the problem persists, contact CLM directly.
          </p>
          {error.digest && (
            <p style={{ marginTop: 8, fontSize: 12, color: "#94a3b8", fontFamily: "monospace" }}>
              Reference: {error.digest}
            </p>
          )}
          <div style={{ marginTop: 24, display: "flex", gap: 8, justifyContent: "center" }}>
            <button
              type="button"
              onClick={reset}
              style={{ padding: "8px 16px", borderRadius: 8, border: 0, background: "#1e3a5f", color: "#fff", cursor: "pointer" }}
            >
              Try again
            </button>
            {/* Plain <a>: a full reload is the safest recovery here. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ padding: "8px 16px", borderRadius: 8, border: "1px solid #cbd5e1", color: "inherit", textDecoration: "none" }}>
              Back to home
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
