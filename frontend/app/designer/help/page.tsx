"use client";

import { HelpDesk } from "@/components/workspace";
import { RoleGuard, Shell } from "@/components/ui";

export default function DesignerHelpPage() {
  return <RoleGuard role="designer">{() => <Shell role="designer"><HelpDesk /></Shell>}</RoleGuard>;
}
