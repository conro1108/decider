import Link from "next/link";

/** Placeholder — step 3 replaces this with the create-a-room flow. */
export default function Home() {
  return (
    <main className="accent-wash flex min-h-dvh flex-col items-center justify-center gap-4">
      <h1 className="display text-7xl font-bold">Decider</h1>
      <p className="text-muted">Your group can’t decide. Decider can.</p>
      <Link href="/kit" className="text-sm text-[var(--accent)] underline">
        design kit →
      </Link>
    </main>
  );
}
