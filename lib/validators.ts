import { z } from "zod";

/** Indian mobile: 10 digits starting 6–9. Stored/sent E.164 as +91XXXXXXXXXX. */
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(
    z
      .string()
      .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number."),
  );

export function toE164(phone10: string): string {
  return `+91${phone10}`;
}

export const otpSchema = z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code.");

export const onboardingSchema = z.object({
  academyName: z.string().trim().min(2, "Academy name is required."),
  city: z.string().trim().min(2, "City is required."),
  academyPhone: z.string().trim().optional().or(z.literal("")),
  branchName: z.string().trim().min(2, "Branch name is required."),
  branchAddress: z.string().trim().optional().or(z.literal("")),
  batchName: z.string().trim().min(1, "Give your first batch a name."),
  ageGroup: z.string().trim().optional().or(z.literal("")),
  capacity: z.coerce.number().int().positive().optional().or(z.nan().transform(() => undefined)),
});
export type OnboardingInput = z.infer<typeof onboardingSchema>;

export const inviteCoachSchema = z.object({
  academyId: z.string().uuid(),
  phone: phoneSchema,
});

export const addStudentSchema = z.object({
  academyId: z.string().uuid(),
  studentName: z.string().trim().min(2, "Student name is required."),
  guardianName: z.string().trim().min(1, "Guardian name is required."),
  guardianPhone: phoneSchema,
  relation: z.string().trim().optional().or(z.literal("")),
  branchId: z.string().uuid().optional().or(z.literal("")),
});

export const acceptInviteSchema = z.object({
  token: z.string().min(10),
});

export const WEEK_DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24-hour).");

export const scheduleSchema = z.object({
  days: z.array(z.enum(WEEK_DAYS)).min(1, "Pick at least one day."),
  start_time: timeSchema,
  end_time: timeSchema,
});
export type Schedule = z.infer<typeof scheduleSchema>;

export const batchSchema = z.object({
  id: z.string().uuid().optional(),
  academyId: z.string().uuid(),
  branchId: z.string().uuid().optional().or(z.literal("")),
  name: z.string().trim().min(1, "Batch name is required."),
  ageGroup: z.string().trim().optional().or(z.literal("")),
  capacity: z.coerce.number().int().positive().optional().or(z.nan().transform(() => undefined)),
  schedule: scheduleSchema,
  coachUserIds: z.array(z.string().uuid()).default([]),
});
export type BatchInput = z.infer<typeof batchSchema>;

export const studentEditSchema = z.object({
  id: z.string().uuid(),
  fullName: z.string().trim().min(2, "Student name is required."),
  dob: z.string().optional().or(z.literal("")),
  gender: z.string().optional().or(z.literal("")),
  jerseyNo: z.coerce.number().int().positive().optional().or(z.nan().transform(() => undefined)),
  battingStyle: z.string().trim().optional().or(z.literal("")),
  bowlingStyle: z.string().trim().optional().or(z.literal("")),
  status: z.enum(["active", "paused", "left"]),
  branchId: z.string().uuid().optional().or(z.literal("")),
});

export const enrollSchema = z.object({
  studentId: z.string().uuid(),
  batchId: z.string().uuid(),
});

// ── Fees (M3) ────────────────────────────────────────────────────────────────
// All amounts cross the wire as integer paise (never rupee floats). Forms
// collect rupees and convert with rupeesToPaise before calling the action.

export const feePlanSchema = z.object({
  id: z.string().uuid().optional(),
  academyId: z.string().uuid(),
  name: z.string().trim().min(1, "Plan name is required."),
  amountPaise: z.coerce.number().int().positive("Enter the fee amount."),
  period: z.enum(["monthly", "quarterly", "one_time"]),
  admissionFeePaise: z.coerce.number().int().min(0, "Amount can't be negative.").default(0),
});
export type FeePlanInput = z.infer<typeof feePlanSchema>;

export const assignFeeSchema = z.object({
  studentId: z.string().uuid(),
  feePlanId: z.string().uuid(),
  discountPaise: z.coerce.number().int().min(0, "Discount can't be negative.").default(0),
  startMonth: z.string().regex(/^\d{4}-\d{2}$/, "Pick a start month."),
});
export type AssignFeeInput = z.infer<typeof assignFeeSchema>;

export const generateInvoicesSchema = z.object({
  academyId: z.string().uuid(),
  periodMonth: z.string().regex(/^\d{4}-\d{2}$/, "Pick a month to bill."),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a due date.").optional().or(z.literal("")),
  // Optional: bill one batch only (empty = whole academy) and prorate joiners.
  batchId: z.string().uuid().optional().or(z.literal("")),
  prorate: z.boolean().optional().default(false),
});
export type GenerateInvoicesInput = z.infer<typeof generateInvoicesSchema>;

export const recordPaymentSchema = z.object({
  invoiceId: z.string().uuid(),
  amountPaise: z.coerce.number().int().positive("Enter the amount received."),
  method: z.enum(["cash", "upi", "card", "bank"]).default("cash"),
});
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

export const cancelInvoiceSchema = z.object({ invoiceId: z.string().uuid() });

export const createPaymentLinkSchema = z.object({ invoiceId: z.string().uuid() });

export const markOverdueSchema = z.object({ academyId: z.string().uuid() });

// ── Reports (M4) ─────────────────────────────────────────────────────────────

export const generateReportsSchema = z.object({
  academyId: z.string().uuid(),
  month: z.string().regex(/^\d{4}-\d{2}$/, "Pick a month to compile."),
});
export type GenerateReportsInput = z.infer<typeof generateReportsSchema>;

export const saveReportSchema = z.object({
  reportId: z.string().uuid(),
  coachNote: z.string().trim().max(2000, "Keep the note under 2000 characters.").optional().or(z.literal("")),
  nextFocus: z.string().trim().max(2000, "Keep the focus under 2000 characters.").optional().or(z.literal("")),
});
export type SaveReportInput = z.infer<typeof saveReportSchema>;

export const publishReportSchema = z.object({
  reportId: z.string().uuid(),
  publish: z.boolean(),
});

export const awardMilestoneSchema = z.object({
  studentId: z.string().uuid(),
  title: z.string().trim().min(2, "Give the achievement a title.").max(120, "Keep the title short."),
  awardedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.").optional().or(z.literal("")),
});
export type AwardMilestoneInput = z.infer<typeof awardMilestoneSchema>;

export const deleteMilestoneSchema = z.object({ milestoneId: z.string().uuid() });

export const sessionReportSchema = z.object({
  batchId: z.string().uuid(),
  studentId: z.string().uuid(),
  sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a session date."),
  // { fieldKey: rating | text | tags }. Unknown keys and wrong-typed/out-of-range
  // values are dropped in the action per the template's field types (cleanFieldValue).
  values: z.record(z.string(), z.union([z.number(), z.string(), z.array(z.string())])).default({}),
  note: z.string().trim().max(2000, "Keep the note under 2000 characters.").optional().or(z.literal("")),
});
export type SessionReportInput = z.infer<typeof sessionReportSchema>;

// ── Announcements (M4) ───────────────────────────────────────────────────────
export const announcementSchema = z.object({
  academyId: z.string().uuid(),
  // "" (or absent) = whole-academy announcement; otherwise a batch id.
  batchId: z.string().uuid().optional().or(z.literal("")),
  title: z.string().trim().min(1, "Add a title.").max(120, "Keep the title under 120 characters."),
  body: z.string().trim().max(2000, "Keep the message under 2000 characters.").optional().or(z.literal("")),
});
export type AnnouncementInput = z.infer<typeof announcementSchema>;

export const deleteAnnouncementSchema = z.object({ announcementId: z.string().uuid() });

// ── Report templates (M4) ────────────────────────────────────────────────────
export const reportTemplateSchema = z.object({
  academyId: z.string().uuid(),
  name: z.string().trim().min(1, "Name the template.").max(80),
  fields: z
    .array(
      z.object({
        key: z
          .string()
          .trim()
          .regex(/^[a-z][a-z0-9_]*$/, "Keys are lowercase letters, digits, underscores.")
          .max(40),
        label: z.string().trim().min(1, "Label each field.").max(60),
        type: z.enum(["rating_5", "text", "tags"]).default("rating_5"),
      }),
    )
    .min(1, "Add at least one skill.")
    .max(12, "Keep it under 12 skills.")
    .refine((f) => new Set(f.map((x) => x.key)).size === f.length, "Skill keys must be unique."),
});
export type ReportTemplateInput = z.infer<typeof reportTemplateSchema>;

export const resetReportTemplateSchema = z.object({ academyId: z.string().uuid() });

