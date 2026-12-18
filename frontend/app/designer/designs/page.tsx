"use client";

import { DesignGallery } from "@/components/workspace";
import { RoleGuard, Shell } from "@/components/ui";

export default function DesignerDesignsPage() {
  return <RoleGuard role="designer">{() => <Shell role="designer">
    <DesignGallery endpoint="/designer/designs" heading="My designs" description="Completed designs approved for the shared design library." />
  </Shell>}</RoleGuard>;
}
