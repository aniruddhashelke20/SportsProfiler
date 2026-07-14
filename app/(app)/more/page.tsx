import Link from "next/link";
import { Users, Megaphone, SlidersHorizontal, ChevronRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { en } from "@/lib/i18n/en";

export const dynamic = "force-dynamic";

const links = [
  { href: "/announcements", label: en.nav.announcements, icon: Megaphone },
  { href: "/reports/template", label: en.reportTemplate.title, icon: SlidersHorizontal },
  { href: "/settings/staff", label: "Staff & coaches", icon: Users },
];

export default function MorePage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">More</h1>
      <Card>
        <CardContent className="divide-y p-0">
          {links.map((l) => {
            const Icon = l.icon;
            return (
              <Link key={l.href} href={l.href} className="flex items-center gap-3 p-4">
                <Icon className="h-5 w-5 text-muted-foreground" />
                <span className="flex-1 text-sm font-medium">{l.label}</span>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </Link>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
