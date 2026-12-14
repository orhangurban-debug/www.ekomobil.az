import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "EkoMobil",
    short_name: "EkoMobil",
    description: "Azərbaycanda VIN yoxlamalı, şəffaf avtomobil alqı-satqı platforması.",
    start_url: "/",
    display: "standalone",
    background_color: "#F4F2EE",
    theme_color: "#0B0F14",
    lang: "az"
  };
}
