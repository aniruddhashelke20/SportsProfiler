import { notFound } from "next/navigation";
import { getUserContext } from "@/lib/auth/context";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReportTemplateForm } from "@/components/forms/report-template-form";
import { DEFAULT_FIELDS, resolveRatingFields } from "@/lib/reports/templates";
import { en } from "@/lib/i18n/en";

export const dynamic = "force-dynamic";

export default async function ReportTemplatePage() {
  const ctx = await getUserContext();
  if (ctx?.activeRole !== "owner" || !ctx.activeAcademyId) notFound();

  const supabase = createClient();
  const { data: tpl } = await supabase
    .from("session_report_templates")
    .select("name, fields")
    .eq("academy_id", ctx.activeAcademyId)
    .maybeSingle<{ name: string; fields: unknown }>();

  const hasCustom = !!tpl;
  const initialFields = tpl ? resolveRatingFields(tpl.fields) : DEFAULT_FIELDS;
  const initialName = tpl?.name ?? en.reportTemplate.defaultName;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">{en.reportTemplate.title}</h1>
      <p className="text-sm text-muted-foreground">{en.reportTemplate.desc}</p>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{en.reportTemplate.skillsLabel}</CardTitle>
        </CardHeader>
        <CardContent>
          <ReportTemplateForm
            academyId={ctx.activeAcademyId}
            initialName={initialName}
            initialFields={initialFields}
            hasCustom={hasCustom}
          />
        </CardContent>
      </Card>
    </div>
  );
}
