"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { phoneSchema, otpSchema, toE164 } from "@/lib/validators";
import { en, t } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type Method = "phone" | "email";

function LoginForm() {
  const router = useRouter();
  const search = useSearchParams();
  const next = search.get("next") || "/";
  const supabase = createClient();

  const [method, setMethod] = useState<Method>("phone");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [stage, setStage] = useState<"enter" | "otp" | "emailSent">("enter");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function sendPhoneOtp() {
    setError(null);
    const parsed = phoneSchema.safeParse(phone);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setPending(true);
    const { error } = await supabase.auth.signInWithOtp({ phone: toE164(parsed.data) });
    setPending(false);
    if (error) return setError(error.message);
    setStage("otp");
  }

  async function verifyPhoneOtp() {
    setError(null);
    const parsed = otpSchema.safeParse(otp);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    const phoneParsed = phoneSchema.safeParse(phone);
    if (!phoneParsed.success) return setError(en.auth.invalidPhone);
    setPending(true);
    const { error } = await supabase.auth.verifyOtp({
      phone: toE164(phoneParsed.data),
      token: parsed.data,
      type: "sms",
    });
    setPending(false);
    if (error) return setError(en.auth.invalidOtp);
    router.replace(next);
    router.refresh();
  }

  async function sendEmailLink() {
    setError(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return setError("Enter a valid email address.");
    setPending(true);
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/api/auth/callback?next=${next}` },
    });
    setPending(false);
    if (error) return setError(error.message);
    setStage("emailSent");
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader className="text-center">
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
          C
        </div>
        <CardTitle>{en.auth.signInTitle}</CardTitle>
        <CardDescription>{en.auth.signInSubtitle}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {stage === "enter" && (
          <>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-secondary p-1">
              {(["phone", "email"] as Method[]).map((m) => (
                <button
                  key={m}
                  onClick={() => {
                    setMethod(m);
                    setError(null);
                  }}
                  className={cn(
                    "rounded-md py-2 text-sm font-medium transition-colors",
                    method === m ? "bg-background shadow-sm" : "text-muted-foreground",
                  )}
                >
                  {m === "phone" ? en.auth.phoneTab : en.auth.emailTab}
                </button>
              ))}
            </div>

            {method === "phone" ? (
              <div className="space-y-2">
                <Label htmlFor="phone">{en.auth.phoneLabel}</Label>
                <div className="flex items-center gap-2">
                  <span className="flex h-12 items-center rounded-md border border-input px-3 text-sm text-muted-foreground">
                    +91
                  </span>
                  <Input
                    id="phone"
                    inputMode="numeric"
                    autoComplete="tel"
                    placeholder={en.auth.phonePlaceholder}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <Button className="w-full" onClick={sendPhoneOtp} disabled={pending}>
                  {en.auth.sendOtp}
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="email">{en.auth.emailLabel}</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Button className="w-full" onClick={sendEmailLink} disabled={pending}>
                  {en.auth.sendOtp}
                </Button>
              </div>
            )}
          </>
        )}

        {stage === "otp" && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {t(en.auth.otpSentTo, { target: `+91 ${phone}` })}
            </p>
            <Label htmlFor="otp">{en.auth.enterOtp}</Label>
            <Input
              id="otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              className="text-center text-2xl tracking-[0.5em]"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
            />
            <Button className="w-full" onClick={verifyPhoneOtp} disabled={pending}>
              {en.auth.verify}
            </Button>
            <Button variant="ghost" className="w-full" onClick={sendPhoneOtp} disabled={pending}>
              {en.auth.resendOtp}
            </Button>
          </div>
        )}

        {stage === "emailSent" && (
          <p className="rounded-md bg-secondary p-4 text-center text-sm">
            We&apos;ve sent a sign-in link to <strong>{email}</strong>. Open it on this device to
            continue.
          </p>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
