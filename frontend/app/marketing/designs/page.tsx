"use client";

import { DesignGallery } from "@/components/workspace";
import { RoleGuard, Shell } from "@/components/ui";

export default function MarketingDesignsPage() {
  return <RoleGuard role="marketing">{() => <Shell role="marketing">
    <DesignGallery endpoint="/design-library" heading="Design library" description="Browse approved designs available for reuse across customer briefs." />
  </Shell>}</RoleGuard>;
}
