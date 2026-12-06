"use client";

export default function SupplyPage() {
  return (
    <main style={{ width: "100%", minHeight: "100dvh", margin: 0, padding: 0, overflow: "hidden" }}>
      <iframe
        src="/supply/index.html"
        title="Snote Supply Management Preview"
        style={{ display: "block", width: "100%", height: "100dvh", border: 0 }}
        loading="eager"
      />
    </main>
  );
}
