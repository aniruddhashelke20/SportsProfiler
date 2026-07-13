import { createClient } from "@/lib/supabase/server";
import { en, t } from "@/lib/i18n";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AcceptInviteButton } from "@/components/forms/accept-invite-button";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

interface InviteInfo {
  role: "coach" | "parent";
  status: "pending" | "accepted" | "expired";
  academy_name: string;
  student_name: string | null;
}

export default async function InvitePage({ params }: { params: { token: string } }) {
  const supabase = createClient();
  const { data } = await supabase.rpc("get_invite", { _token: params.token });
  const info = data as InviteInfo | null;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
            🏏
          </div>
          {!info ? (
            <CardTitle>{en.invite.inviteInvalid}</CardTitle>
          ) : info.status === "expired" ? (
            <CardTitle>{en.invite.inviteExpired}</CardTitle>
          ) : (
            <>
              <CardTitle>{t(en.invite.joinTitle, { academy: info.academy_name })}</CardTitle>
              <CardDescription>
                {info.role === "coach"
                  ? en.invite.joinAsCoach
                  : t(en.invite.joinAsGuardian, { student: info.student_name ?? "your child" })}
              </CardDescription>
            </>
          )}
        </CardHeader>
        <CardContent>
          {info && info.status === "pending" ? (
            user ? (
              <AcceptInviteButton token={params.token} />
            ) : (
              <Link href={`/login?next=/invite/${params.token}`}>
                <Button className="w-full" size="lg">
                  Sign in to accept
                </Button>
              </Link>
            )
          ) : (
            info?.status === "accepted" && (
              <Link href="/">
                <Button variant="outline" className="w-full">
                  {en.common.continue}
                </Button>
              </Link>
            )
          )}
        </CardContent>
      </Card>
    </main>
  );
}
