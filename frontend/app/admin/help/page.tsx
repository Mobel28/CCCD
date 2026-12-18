"use client";

import { HelpDesk } from "@/components/workspace";
import { RoleGuard, Shell } from "@/components/ui";

export default function AdminHelpPage() {
  return <RoleGuard role="super_admin">{() => <Shell role="super_admin"><HelpDesk adminInbox /></Shell>}</RoleGuard>;
}
