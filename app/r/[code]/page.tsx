import type { Metadata } from "next";
import { peekRoom } from "@/lib/peek";
import { RoomClient } from "./RoomClient";

type Props = { params: Promise<{ code: string }> };

/** The unfurl copy next to the OG image — the invite half of the growth loop. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const peek = await peekRoom(code);
  const title = !peek
    ? "Decider"
    : peek.phase === "revealed" && peek.winner
      ? `${peek.winner} — that's settled, then`
      : peek.question;
  const description = !peek
    ? "Your group can't decide. Decider can."
    : peek.phase === "revealed"
      ? `The votes are in on “${peek.question}”. See how it went down.`
      : "Tap in, pick a name, have a say. Takes 90 seconds.";
  return {
    title,
    description,
    openGraph: { title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function RoomPage({ params }: Props) {
  const { code } = await params;
  return <RoomClient code={code.toUpperCase()} />;
}
