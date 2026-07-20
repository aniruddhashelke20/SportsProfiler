"use client";

import { useState, useTransition } from "react";
import { createPaymentLinkAction } from "@/app/actions/fees";
import { Button } from "@/components/ui/button";
import { Check, Copy, Link2 } from "lucide-react";

/** Owner action: mint a Razorpay payment link for the invoice and surface the
 *  short_url to copy/share. The payment itself lands via the webhook. */
export function PaymentLinkButton({ invoiceId }: { invoiceId: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  function create() {
    setError(null);
    start(async () => {
      const res = await createPaymentLinkAction({ invoiceId });
      if (!res.ok) return setError(res.error);
      setUrl(res.url);
    });
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard may be unavailable; the link is still visible to copy by hand */
    }
  }

  if (url) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">Payment link ready — share with the guardian:</p>
        <div className="flex items-center gap-2">
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="flex-1 truncate rounded-md border bg-muted/40 px-3 py-2 text-sm text-primary underline"
          >
            {url}
          </a>
          <Button size="icon" variant="outline" onClick={copy} aria-label="Copy link">
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button variant="outline" className="w-full" onClick={create} disabled={pending}>
        <Link2 className="mr-2 h-4 w-4" />
        {pending ? "Creating link…" : "Create payment link"}
      </Button>
    </div>
  );
}
