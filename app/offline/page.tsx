import { WifiOff } from "lucide-react";

export const metadata = { title: "Offline — CreaseOS" };

/** Static fallback the service worker serves when a navigation fails offline.
 *  Deliberately auth-free and dependency-light so it renders from cache. */
export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 px-6 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10 text-primary">
        <WifiOff className="h-8 w-8" />
      </div>
      <h1 className="text-xl font-semibold">You&rsquo;re offline</h1>
      <p className="text-sm text-muted-foreground">
        CreaseOS needs a connection for this page. Attendance you mark while offline is
        saved on this device and syncs automatically once you&rsquo;re back online.
      </p>
      <a
        href="/"
        className="mt-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
      >
        Try again
      </a>
    </main>
  );
}
