"use client";

import { useState } from "react";
import { Bookmark, BookmarkCheck } from "lucide-react";

export function SaveSearchButton({ queryParams }: { queryParams: object }) {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  async function onSave() {
    setState("saving");
    try {
      const response = await fetch("/api/user/saved-searches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ queryParams })
      });
      if (response.status === 401) {
        const next = `${window.location.pathname}${window.location.search}`;
        window.location.href = `/login?next=${encodeURIComponent(next)}`;
        return;
      }
      setState(response.ok ? "saved" : "error");
    } catch (err) {
      console.error("save search error:", err);
      setState("error");
    }
  }

  const Icon = state === "saved" ? BookmarkCheck : Bookmark;
  return (
    <button
      type="button"
      onClick={onSave}
      disabled={state === "saving" || state === "saved"}
      className={`chip shrink-0 gap-1.5 ${state === "saved" ? "chip-active" : ""}`}
      aria-live="polite"
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {state === "saved" ? "Saxlanıldı" : state === "error" ? "Alınmadı, yenidən" : state === "saving" ? "Saxlanır…" : "Axtarışı saxla"}
    </button>
  );
}
