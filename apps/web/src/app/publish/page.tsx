import { getDealerPublishContext } from "@/server/dealer-publish-context";
import { VehiclePublishForm } from "./vehicle-publish-form";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Elan yerləşdir",
  description: "EkoMobil-də avtomobil elanı yerləşdirin.",
  alternates: { canonical: "/publish" },
  robots: { index: false, follow: true }
};

export default async function PublishPage() {
  const dealerPublishContext = await getDealerPublishContext();
  return <VehiclePublishForm dealerPublishContext={dealerPublishContext} />;
}
