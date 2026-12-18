"use client";

import { HelpDesk } from "@/components/workspace";
import { RoleGuard, Shell } from "@/components/ui";

export default function MarketingHelpPage() {
  return <RoleGuard role="marketing">{() => <Shell role="marketing"><HelpDesk /></Shell>}</RoleGuard>;
}
