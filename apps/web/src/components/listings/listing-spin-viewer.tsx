"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, MoveHorizontal, Pause, Play } from "lucide-react";
import type { SpinFrame } from "@/lib/listing-spin";
import { photoTagLabel, type ImagePhotoTag } from "@/lib/vehicle-media-angles";

/** Sürüşdürmədə bir kadra keçmək üçün lazım olan piksel məsafəsi. */
const DRAG_STEP_PX = 48;
const AUTOPLAY_MS = 420;

/**
 * 360° dövrə baxışı (M1): satıcının 8 xarici bucaq şəklindən fırlatma.
 * Bütün kadrlar əvvəlcədən yüklənir və üst-üstə qoyulur — keçid ani olur.
 * İdarə: sürüşdürmə (siçan/toxunuş), ox düymələri, slider, avtomatik fırlatma.
 */
export function ListingSpinViewer({ frames, title }: { frames: SpinFrame[]; title: string }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; start: number } | null>(null);
  const count = frames.length;

  const go = useCallback((next: number) => setIndex(((next % count) + count) % count), [count]);

  // İlk açılışda bir dövrə avtomatik fırlanır (azaldılmış hərəkət seçilməyibsə).
  const intro = useRef<number | null>(null);
  const stopIntro = useCallback(() => {
    if (intro.current !== null) window.clearInterval(intro.current);
    intro.current = null;
  }, []);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let step = 0;
    intro.current = window.setInterval(() => {
      step += 1;
      setIndex(step % count);
      if (step >= count) stopIntro();
    }, AUTOPLAY_MS);
    return stopIntro;
  }, [count, stopIntro]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % count), AUTOPLAY_MS);
    return () => window.clearInterval(timer);
  }, [playing, count]);

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    stopIntro();
    setPlaying(false);
    setDragging(true);
    drag.current = { x: e.clientX, start: index };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const steps = Math.round((e.clientX - drag.current.x) / DRAG_STEP_PX);
    go(drag.current.start - steps);
  }
  function onPointerUp() {
    drag.current = null;
    setDragging(false);
  }
  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    stopIntro();
    if (e.key === "ArrowRight") { e.preventDefault(); setPlaying(false); go(index + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); setPlaying(false); go(index - 1); }
  }

  const current = frames[index];
  const rad = (current.degrees * Math.PI) / 180;
  const camX = 48 + 38 * Math.sin(rad);
  const camY = 48 - 38 * Math.cos(rad);
  const angleLabel = photoTagLabel(current.tag as ImagePhotoTag);

  return (
    <section aria-label="360 dərəcə dövrə" className="flex flex-col gap-3 rounded-[28px] bg-[#0B0F14] p-3 text-[#F4F2EE] sm:p-4">
      <div
        role="slider"
        tabIndex={0}
        aria-label={`${title}: 360° baxış. Fırlatmaq üçün sürüşdürün və ya ox düymələrindən istifadə edin`}
        aria-valuemin={1}
        aria-valuemax={count}
        aria-valuenow={index + 1}
        aria-valuetext={angleLabel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        className={`relative aspect-[4/3] select-none overflow-hidden rounded-[20px] bg-[#161B22] outline-none focus-visible:ring-2 focus-visible:ring-[#4DB8E8] ${
          dragging ? "cursor-grabbing" : "cursor-grab"
        }`}
        style={{ touchAction: "pan-y" }}
      >
        {frames.map((frame, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- bütün kadrlar eyni anda yüklənməlidir (ani keçid üçün)
          <img
            key={frame.tag}
            src={frame.url}
            alt={i === index ? `${title} — ${photoTagLabel(frame.tag as ImagePhotoTag)}` : ""}
            aria-hidden={i === index ? undefined : true}
            draggable={false}
            loading={i === 0 ? "eager" : "lazy"}
            decoding="async"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            style={{ opacity: i === index ? 1 : 0 }}
          />
        ))}

        <div className="pointer-events-none absolute right-3 top-3 rounded-2xl bg-[#0B0F14]/85 p-2">
          <svg width="72" height="72" viewBox="0 0 96 96" aria-hidden="true">
            <circle cx="48" cy="48" r="38" fill="none" stroke="#2A313B" strokeWidth="2" strokeDasharray="2 4" />
            <rect x="39" y="28" width="18" height="40" rx="7" fill="#2A313B" stroke="#9AA3AE" strokeWidth="1.5" />
            <rect x="42" y="32" width="12" height="7" rx="2" fill="#4A525E" />
            <line x1="48" y1="48" x2={camX} y2={camY} stroke="#4DB8E8" strokeWidth="1.5" strokeDasharray="3 3" />
            <circle cx={camX} cy={camY} r="6" fill="#4DB8E8" stroke="#0B0F14" strokeWidth="2" />
          </svg>
        </div>

        <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
          <span className="font-data rounded-lg bg-[#0B0F14]/85 px-2.5 py-1.5 text-xs font-bold text-[#4DB8E8]">360°</span>
          <span className="rounded-lg bg-[#0B0F14]/85 px-2.5 py-1.5 text-xs">{angleLabel}</span>
        </div>

        <div className="font-data pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-[#0B0F14]/85 px-3.5 py-2 text-xs">
          <MoveHorizontal className="h-4 w-4 text-[#4DB8E8]" aria-hidden="true" />
          Sürüşdür və fırlat
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => { stopIntro(); setPlaying(false); go(index - 1); }}
          aria-label="Əvvəlki bucaq"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#2A313B] transition hover:border-[#4DB8E8]"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="flex flex-1 gap-1" aria-hidden="true">
          {frames.map((frame, i) => (
            <span
              key={frame.tag}
              className={`h-1.5 flex-1 rounded-full transition-colors ${i === index ? "bg-[#4DB8E8]" : "bg-[#2A313B]"}`}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={() => { stopIntro(); setPlaying(false); go(index + 1); }}
          aria-label="Növbəti bucaq"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#2A313B] transition hover:border-[#4DB8E8]"
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => { stopIntro(); setPlaying((p) => !p); }}
          aria-pressed={playing}
          className="btn-primary !min-h-11 shrink-0 px-4 text-sm"
        >
          {playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
          {playing ? "Dayandır" : "Fırlat"}
        </button>
      </div>
    </section>
  );
}
