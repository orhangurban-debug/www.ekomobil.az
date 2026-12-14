/**
 * 360° dövrə (M1): satıcının artıq çəkdiyi 8 xarici bucaq şəklindən fırlanan baxış qurulur.
 * Sıra: maşının ətrafında bir istiqamətdə dövrə (ön → ön sol → sol → ... → ön sağ).
 */

export const SPIN_TAG_ORDER = [
  "exterior_front",
  "exterior_front_left",
  "exterior_left",
  "exterior_rear_left",
  "exterior_rear",
  "exterior_rear_right",
  "exterior_right",
  "exterior_front_right"
] as const;

export type SpinTag = (typeof SPIN_TAG_ORDER)[number];

export interface SpinFrame {
  url: string;
  tag: SpinTag;
  /** Bucağın dərəcəsi (ön = 0°, saat əqrəbi istiqamətində). */
  degrees: number;
}

/** Fırlatmanın mənalı olması üçün minimum bucaq sayı. */
export const MIN_SPIN_FRAMES = 6;

export function buildSpinFrames(
  urls: string[],
  tags: Array<string | null | undefined> | undefined
): SpinFrame[] {
  if (!tags || tags.length === 0) return [];
  const firstByTag = new Map<string, string>();
  urls.forEach((url, index) => {
    const tag = tags[index];
    if (tag && !firstByTag.has(tag)) firstByTag.set(tag, url);
  });
  const frames: SpinFrame[] = [];
  SPIN_TAG_ORDER.forEach((tag, index) => {
    const url = firstByTag.get(tag);
    if (url) frames.push({ url, tag, degrees: index * 45 });
  });
  return frames.length >= MIN_SPIN_FRAMES ? frames : [];
}
