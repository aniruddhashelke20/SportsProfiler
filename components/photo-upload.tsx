"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import { setStudentPhotoAction } from "@/app/actions/students";
import { Button } from "@/components/ui/button";
import { Camera } from "lucide-react";

const BUCKET = "student-photos";

export function PhotoUpload({
  academyId,
  studentId,
  initialUrl,
  fallback,
}: {
  academyId: string;
  studentId: string;
  initialUrl: string | null;
  fallback: string;
}) {
  const router = useRouter();
  const supabase = createClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(initialUrl);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const ext = file.name.split(".").pop() || "jpg";
    const path = `${academyId}/${studentId}/photo-${Date.now()}.${ext}`;

    const { error: upErr } = await supabase.storage
      .from(BUCKET)
      .upload(path, file, { upsert: true, contentType: file.type });
    if (upErr) return setError(upErr.message);

    setPreview(URL.createObjectURL(file));
    start(async () => {
      const res = await setStudentPhotoAction(studentId, path);
      if (!res.ok) setError(res.error);
      else router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative h-24 w-24 overflow-hidden rounded-full bg-secondary">
        {preview ? (
          <Image src={preview} alt="Student photo" fill className="object-cover" unoptimized />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-3xl font-semibold">
            {fallback}
          </div>
        )}
      </div>
      <input ref={inputRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
      <Button variant="outline" size="sm" onClick={() => inputRef.current?.click()} disabled={pending}>
        <Camera className="h-4 w-4" /> {pending ? "Saving…" : "Photo"}
      </Button>
      {error && <p className="text-center text-xs text-destructive">{error}</p>}
    </div>
  );
}
