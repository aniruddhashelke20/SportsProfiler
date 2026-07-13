"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { queueSave, allQueued, removeQueued } from "@/lib/offline/queue";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Check, Cloud, CloudOff, Loader2, WifiOff } from "lucide-react";

type Status = "present" | "absent" | "late";
const CYCLE: Status[] = ["present", "absent", "late"];
const STATUS_STYLE: Record<Status, string> = {
  present: "border-primary/40 bg-primary/10 text-primary",
  absent: "border-destructive/40 bg-destructive/10 text-destructive",
  late: "border-amber-500/40 bg-amber-500/10 text-amber-600",
};
const STATUS_LABEL: Record<Status, string> = { present: "Present", absent: "Absent", late: "Late" };

export interface Batch {
  id: string;
  name: string;
  roster: { id: string; name: string }[];
}

type SaveState = "idle" | "saving" | "saved" | "queued" | "error";

export function AttendanceMarker({
  batches,
  today,
  initialMarks,
}: {
  batches: Batch[];
  today: string;
  initialMarks: Record<string, Record<string, Status>>;
}) {
  const supabase = createClient();
  const [batchId, setBatchId] = useState(batches[0]?.id ?? "");
  const [date, setDate] = useState(today);
  const [marks, setMarks] = useState<Record<string, Status>>({});
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [online, setOnline] = useState(true);
  const [pendingSync, setPendingSync] = useState(0);

  const batch = batches.find((b) => b.id === batchId);

  const defaultAllPresent = useCallback((b?: Batch) => {
    const m: Record<string, Status> = {};
    b?.roster.forEach((s) => (m[s.id] = "present"));
    return m;
  }, []);

  // Load marks for the chosen batch/date. Fast path: prefilled "today" marks.
  const loadMarks = useCallback(
    async (b: Batch, d: string) => {
      const seed = defaultAllPresent(b);
      if (d === today && initialMarks[b.id]) {
        setMarks({ ...seed, ...initialMarks[b.id] });
        return;
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setMarks(seed);
        return;
      }
      const { data } = await supabase
        .from("attendance_sessions")
        .select("attendance_records(student_id, status)")
        .eq("batch_id", b.id)
        .eq("session_date", d)
        .maybeSingle<{ attendance_records: { student_id: string; status: Status }[] }>();
      const existing: Record<string, Status> = {};
      data?.attendance_records?.forEach((r) => (existing[r.student_id] = r.status));
      setMarks({ ...seed, ...existing });
    },
    [defaultAllPresent, initialMarks, supabase, today],
  );

  useEffect(() => {
    if (batch) loadMarks(batch, date);
    setSaveState("idle");
  }, [batch, date, loadMarks]);

  // Flush any offline-queued saves. Idempotent RPC ⇒ safe to replay.
  const flushQueue = useCallback(async () => {
    const queued = await allQueued();
    setPendingSync(queued.length);
    for (const q of queued) {
      const { error } = await supabase.rpc("upsert_attendance", {
        _batch_id: q.batchId,
        _session_date: q.sessionDate,
        _records: q.records,
      });
      if (!error) await removeQueued(q.key);
    }
    setPendingSync((await allQueued()).length);
  }, [supabase]);

  useEffect(() => {
    setOnline(navigator.onLine);
    const goOnline = () => {
      setOnline(true);
      flushQueue();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    flushQueue();
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, [flushQueue]);

  function toggle(studentId: string) {
    setMarks((m) => {
      const cur = m[studentId] ?? "present";
      const next = CYCLE[(CYCLE.indexOf(cur) + 1) % CYCLE.length];
      return { ...m, [studentId]: next };
    });
    setSaveState("idle");
  }

  async function save() {
    if (!batch) return;
    const records = batch.roster.map((s) => ({ student_id: s.id, status: marks[s.id] ?? "present" }));
    const key = `${batch.id}:${date}`;

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      await queueSave({ key, batchId: batch.id, sessionDate: date, records, queuedAt: Date.now() });
      setSaveState("queued");
      setPendingSync((await allQueued()).length);
      return;
    }

    setSaveState("saving");
    const { error } = await supabase.rpc("upsert_attendance", {
      _batch_id: batch.id,
      _session_date: date,
      _records: records,
    });
    if (error) {
      // Network blip mid-save — keep the work locally.
      await queueSave({ key, batchId: batch.id, sessionDate: date, records, queuedAt: Date.now() });
      setSaveState("queued");
      setPendingSync((await allQueued()).length);
    } else {
      setSaveState("saved");
    }
  }

  const counts = batch?.roster.reduce(
    (acc, s) => {
      acc[marks[s.id] ?? "present"]++;
      return acc;
    },
    { present: 0, absent: 0, late: 0 } as Record<Status, number>,
  );

  if (!batches.length) {
    return (
      <p className="rounded-md border p-6 text-center text-sm text-muted-foreground">
        You&apos;re not assigned to any batches yet.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <select
          value={batchId}
          onChange={(e) => setBatchId(e.target.value)}
          className="h-11 flex-1 rounded-md border border-input bg-background px-3 text-sm font-medium"
        >
          {batches.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
        <input
          type="date"
          value={date}
          max={today}
          onChange={(e) => setDate(e.target.value)}
          className="h-11 rounded-md border border-input bg-background px-3 text-sm"
        />
      </div>

      <div className="flex items-center justify-between text-xs">
        <div className="flex gap-3">
          <span className="text-primary">{counts?.present ?? 0} present</span>
          <span className="text-destructive">{counts?.absent ?? 0} absent</span>
          <span className="text-amber-600">{counts?.late ?? 0} late</span>
        </div>
        <SyncBadge online={online} pending={pendingSync} />
      </div>

      <ul className="space-y-2">
        {batch?.roster.map((s) => {
          const status = marks[s.id] ?? "present";
          return (
            <li key={s.id}>
              <button
                onClick={() => toggle(s.id)}
                className={cn(
                  "flex w-full items-center justify-between rounded-lg border-2 p-4 text-left transition-colors",
                  STATUS_STYLE[status],
                )}
              >
                <span className="text-base font-medium text-foreground">{s.name}</span>
                <span className="text-sm font-semibold">{STATUS_LABEL[status]}</span>
              </button>
            </li>
          );
        })}
        {!batch?.roster.length && (
          <li className="rounded-md border p-6 text-center text-sm text-muted-foreground">
            No students enrolled in this batch.
          </li>
        )}
      </ul>

      <div className="sticky bottom-20 z-10">
        <Button
          size="lg"
          className="w-full shadow-lg"
          onClick={save}
          disabled={saveState === "saving" || !batch?.roster.length}
        >
          {saveState === "saving" ? (
            <><Loader2 className="h-5 w-5 animate-spin" /> Saving…</>
          ) : saveState === "saved" ? (
            <><Check className="h-5 w-5" /> Saved</>
          ) : saveState === "queued" ? (
            <><CloudOff className="h-5 w-5" /> Saved offline · will sync</>
          ) : (
            "Save attendance"
          )}
        </Button>
      </div>
    </div>
  );
}

function SyncBadge({ online, pending }: { online: boolean; pending: number }) {
  if (!online)
    return (
      <span className="flex items-center gap-1 text-muted-foreground">
        <WifiOff className="h-3.5 w-3.5" /> Offline
      </span>
    );
  if (pending > 0)
    return (
      <span className="flex items-center gap-1 text-amber-600">
        <Cloud className="h-3.5 w-3.5" /> Syncing {pending}
      </span>
    );
  return (
    <span className="flex items-center gap-1 text-muted-foreground">
      <Cloud className="h-3.5 w-3.5" /> Synced
    </span>
  );
}
