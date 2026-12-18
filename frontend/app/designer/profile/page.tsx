"use client";

import { ProfilePage } from "@/components/workspace";
import { RoleGuard, Shell } from "@/components/ui";

export default function DesignerProfilePage() {
  return <RoleGuard role="designer">{() => <Shell role="designer"><ProfilePage role="designer" /></Shell>}</RoleGuard>;
}
