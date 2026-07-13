import { Card, CardContent } from "@/components/ui/card";

/** Milestone-gated stub. Keeps the nav complete while the feature is built in a
 *  later milestone. */
export function Placeholder({ title, milestone }: { title: string; milestone: string }) {
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">{title}</h1>
      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-secondary text-lg">
            🏏
          </div>
          <p className="font-medium">Coming in {milestone}</p>
          <p className="max-w-xs text-sm text-muted-foreground">
            This screen is part of a later milestone. The data model and access rules for it are
            already in place.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
