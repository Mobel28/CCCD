"use client";

import { DesignGallery } from "@/components/workspace";
import { RoleGuard, Shell } from "@/components/ui";

export default function AdminDesignsPage() {
  return <RoleGuard role="super_admin">{() => <Shell role="super_admin">
    <DesignGallery endpoint="/design-library" heading="Design library" description="Browse completed designs and seed designs available in the shared catalog." />
  </Shell>}</RoleGuard>;
}
