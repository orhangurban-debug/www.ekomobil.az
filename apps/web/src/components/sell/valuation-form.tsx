"use client";

import { useMemo, useState } from "react";
import { CAR_MAKES, getModelsForMake } from "@/lib/car-data";

const CURRENT_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: CURRENT_YEAR - 1979 }, (_, i) => CURRENT_YEAR - i);

export function ValuationForm({
  initial,
  tone = "dark"
}: {
  initial?: { make?: string; model?: string; year?: number; mileageKm?: number };
  tone?: "dark" | "light";
}) {
  const [make, setMake] = useState(initial?.make ?? "");
  const [model, setModel] = useState(initial?.model ?? "");
  const models = useMemo(() => (make ? getModelsForMake(make) : []), [make]);
  const field = tone === "dark" ? "input-field-dark" : "input-field";
  const label = tone === "dark" ? "text-xs text-[#B9C0CA]" : "text-xs text-[#4A525E]";

  return (
    <form action="/sell" method="get" className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <label className="flex min-w-0 flex-col gap-1.5">
        <span className={label}>Marka</span>
        <select
          name="make"
          required
          value={make}
          onChange={(e) => { setMake(e.target.value); setModel(""); }}
          className={`${field} w-full`}
        >
          <option value="">Seçin</option>
          {CAR_MAKES.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      <label className="flex min-w-0 flex-col gap-1.5">
        <span className={label}>Model</span>
        <select
          name="model"
          required
          disabled={!make}
          value={model}
          onChange={(e) => setModel(e.target.value)}
          className={`${field} w-full disabled:opacity-60`}
        >
          <option value="">{make ? "Seçin" : "Əvvəl marka"}</option>
          {models.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </label>
      <label className="flex min-w-0 flex-col gap-1.5">
        <span className={label}>Buraxılış ili</span>
        <select name="year" required defaultValue={initial?.year ?? ""} className={`${field} w-full`}>
          <option value="">Seçin</option>
          {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </label>
      <label className="flex min-w-0 flex-col gap-1.5">
        <span className={label}>Yürüş, km</span>
        <input
          name="mileage"
          type="number"
          inputMode="numeric"
          min={0}
          max={2000000}
          step={1000}
          placeholder="məs. 140000"
          defaultValue={initial?.mileageKm ?? ""}
          className={`${field} w-full font-data`}
        />
      </label>
      <button type="submit" className="btn-primary col-span-full justify-center py-3">
        Qiyməti göstər
      </button>
    </form>
  );
}
