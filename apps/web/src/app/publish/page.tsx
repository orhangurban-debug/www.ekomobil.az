import { getDealerPublishContext } from "@/server/dealer-publish-context";
import { VehiclePublishForm } from "./vehicle-publish-form";
import type { Metadata } from "next";
import { parsePublishPrefill } from "@/lib/publish-prefill";

export const metadata: Metadata = {
  title: "Elan yerləşdir",
  description: "EkoMobil-də avtomobil elanı yerləşdirin.",
  alternates: { canonical: "/publish" },
  robots: { index: false, follow: true }
};

export default async function PublishPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [dealerPublishContext, params] = await Promise.all([getDealerPublishContext(), searchParams]);
  return <VehiclePublishForm dealerPublishContext={dealerPublishContext} prefill={parsePublishPrefill(params)} />;
}
