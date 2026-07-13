import { redirect } from "next/navigation";
import { getUserContext, roleHome } from "@/lib/auth/context";

export const dynamic = "force-dynamic";

export default async function RootPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");
  if (ctx.memberships.length === 0) redirect("/onboarding");
  redirect(roleHome(ctx.activeRole));
}
