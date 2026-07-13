"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Users, CalendarDays, Wallet, MoreHorizontal,
  ClipboardCheck, FileText, Home, Megaphone, type LucideIcon,
} from "lucide-react";
import { en } from "@/lib/i18n";
import { signOutAction, setActiveAcademyAction } from "@/app/actions/auth";
import type { Membership, Role } from "@/lib/auth/context";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

const NAV: Record<Role, NavItem[]> = {
  owner: [
    { href: "/dashboard", label: en.nav.dashboard, icon: LayoutDashboard },
    { href: "/students", label: en.nav.students, icon: Users },
    { href: "/batches", label: en.nav.batches, icon: CalendarDays },
    { href: "/fees", label: en.nav.fees, icon: Wallet },
    { href: "/more", label: en.nav.more, icon: MoreHorizontal },
  ],
  coach: [
    { href: "/my-batches", label: en.nav.myBatches, icon: CalendarDays },
    { href: "/attendance", label: en.nav.attendance, icon: ClipboardCheck },
    { href: "/reports", label: en.nav.reports, icon: FileText },
    { href: "/announcements", label: en.nav.announcements, icon: Megaphone },
  ],
  parent: [
    { href: "/home", label: en.nav.home, icon: Home },
    { href: "/attendance", label: en.nav.attendance, icon: ClipboardCheck },
    { href: "/reports", label: en.nav.reports, icon: FileText },
    { href: "/fees", label: en.nav.fees, icon: Wallet },
  ],
};

export function AppShell({
  role,
  memberships,
  activeAcademyId,
  userName,
  children,
}: {
  role: Role;
  memberships: Membership[];
  activeAcademyId: string | null;
  userName: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const items = NAV[role];
  const active = memberships.find((m) => m.academyId === activeAcademyId);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-background/95 px-4 py-3 backdrop-blur">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{active?.academyName ?? en.common.appName}</p>
          <p className="text-xs capitalize text-muted-foreground">
            {en.roles[role]} · {userName}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {memberships.length > 1 && (
            <form action={setActiveAcademyAction.bind(null, nextAcademy(memberships, activeAcademyId))}>
              <button className="rounded-md border px-2 py-1 text-xs text-muted-foreground">
                Switch
              </button>
            </form>
          )}
          <form action={signOutAction}>
            <button className="rounded-md border px-3 py-1 text-xs">{en.auth.signOut}</button>
          </form>
        </div>
      </header>

      <main className="flex-1 px-4 py-5 pb-24">{children}</main>

      <nav className="fixed inset-x-0 bottom-0 z-10 mx-auto flex max-w-3xl border-t bg-background">
        {items.map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors",
                isActive ? "text-primary" : "text-muted-foreground",
              )}
            >
              <Icon className={cn("h-6 w-6", isActive && "stroke-[2.5]")} />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function nextAcademy(memberships: Membership[], activeId: string | null): string {
  const ids = [...new Set(memberships.map((m) => m.academyId))];
  const idx = ids.indexOf(activeId ?? ids[0]);
  return ids[(idx + 1) % ids.length];
}
