/**
 * Elan detal səhifəsinin görünürlüyü: aktiv elanlar hamıya açıqdır; qalan statuslar
 * (gözləmədə, rədd edilmiş, arxiv, satılıb və s.) yalnız sahibinə və moderatorlara görünür.
 */
export function canViewListingDetail(input: {
  status: string;
  viewerRole?: string | null;
  isOwner: boolean;
}): boolean {
  if (input.status === "active") return true;
  if (input.isOwner) return true;
  return input.viewerRole === "admin" || input.viewerRole === "support";
}
