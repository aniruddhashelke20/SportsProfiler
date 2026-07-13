import { redirect } from "next/navigation";
import { getUserContext, roleHome } from "@/lib/auth/context";
import { OnboardingWizard } from "@/components/onboarding-wizard";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const ctx = await getUserContext();
  if (!ctx) redirect("/login");
  // Already part of an academy — no need to onboard.
  if (ctx.memberships.length > 0) redirect(roleHome(ctx.activeRole));

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <OnboardingWizard />
    </main>
  );
}
