"use client";

import { ProfilePage } from "@/components/workspace";
import { RoleGuard, Shell } from "@/components/ui";

export default function MarketingProfilePage() {
  return <RoleGuard role="marketing">{() => <Shell role="marketing"><ProfilePage role="marketing" /></Shell>}</RoleGuard>;
}
