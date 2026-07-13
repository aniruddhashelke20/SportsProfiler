import Link from "next/link";
import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/auth/context";
import { getFeePlans, getStudentsWithFees } from "@/lib/data";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FeePlanForm } from "@/components/forms/fee-plan-form";
import { AssignFeeForm } from "@/components/forms/assign-fee-form";
import { formatPaise } from "@/lib/format";
import { en } from "@/lib/i18n/en";
import { ChevronLeft } from "lucide-react";

export const dynamic = "force-dynamic";

const PERIOD_LABEL: Record<string, string> = {
  monthly: en.fees.monthly,
  quarterly: en.fees.quarterly,
  one_time: en.fees.oneTime,
};

export default async function FeePlansPage() {
  const ctx = await getUserContext();
  if (!ctx || ctx.activeRole !== "owner") redirect("/fees");
  const academyId = ctx.activeAcademyId!;
  const [plans, students] = await Promise.all([
    getFeePlans(academyId),
    getStudentsWithFees(academyId),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Link href="/fees">
          <Button size="icon" variant="ghost"><ChevronLeft className="h-5 w-5" /></Button>
        </Link>
        <h1 className="text-xl font-semibold">{en.fees.plans}</h1>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">{en.fees.newPlan}</CardTitle></CardHeader>
        <CardContent><FeePlanForm academyId={academyId} /></CardContent>
      </Card>

      {plans.length > 0 && (
        <ul className="space-y-2">
          {plans.map((p) => (
            <li key={p.id}>
              <Card>
                <CardContent className="flex items-center justify-between p-4">
                  <div>
                    <p className="font-medium">{p.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {PERIOD_LABEL[p.period]}
                      {p.admission_fee_paise > 0 ? ` · admission ${formatPaise(p.admission_fee_paise)}` : ""}
                    </p>
                  </div>
                  <p className="font-semibold">{formatPaise(p.amount_paise)}</p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Card>
        <CardHeader><CardTitle className="text-base">{en.fees.assignPlan}</CardTitle></CardHeader>
        <CardContent>
          <AssignFeeForm
            students={students.map((s) => ({ id: s.id, full_name: s.full_name }))}
            plans={plans.map((p) => ({ id: p.id, name: p.name }))}
          />
        </CardContent>
      </Card>

      {students.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-medium text-muted-foreground">Students</p>
          <ul className="space-y-2">
            {students.map((s) => (
              <li key={s.id}>
                <Card>
                  <CardContent className="flex items-center justify-between p-4">
                    <p className="font-medium">{s.full_name}</p>
                    <p className="text-sm text-muted-foreground">
                      {s.planName
                        ? s.planName + (s.discountPaise > 0 ? ` · −${formatPaise(s.discountPaise)}` : "")
                        : en.fees.unassigned}
                    </p>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
