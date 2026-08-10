import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { peekRoom } from "@/lib/peek";

/**
 * The link unfurl IS the invite (and, once revealed, the announcement) —
 * VISION.md's growth loop. One dynamic image covers both: mid-game links
 * sell the question, revealed links spoil the winner on purpose.
 *
 * Satori renders from scratch, so the accents from globals.css are restated
 * here — keep the two in sync if the palette ever moves.
 */

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Decider — your group can't decide. Decider can.";

const ACCENTS: Record<string, [string, string]> = {
  lime: ["#c8ff2e", "#3dffb0"],
  tangerine: ["#ff7a1a", "#ff3d8a"],
  violet: ["#a06bff", "#ff6bd6"],
  cyan: ["#2ee6ff", "#6b8aff"],
};

const font = (file: string) =>
  readFile(join(process.cwd(), "lib", "fonts", file));

export default async function OgImage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const peek = await peekRoom(code);
  const [accent, accent2] = ACCENTS[peek?.accent ?? "violet"];
  const revealed = peek?.phase === "revealed" && peek.winner;

  const headline = revealed ? peek.winner! : (peek?.question ?? "Decider");
  const headlineSize =
    headline.length <= 24 ? 104 : headline.length <= 60 ? 76 : 54;

  const kicker = !peek
    ? ""
    : revealed
      ? peek.question
      : "You've been summoned to settle";
  const footer = !peek
    ? "Your group can't decide. Decider can."
    : revealed
      ? `That's settled, then. Decided by ${peek.players} ${peek.players === 1 ? "person" : "people"}.`
      : peek.players === 1
        ? "1 friend is already in — tap to join"
        : `${peek.players} friends are already in — tap to join`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          backgroundColor: "#0e0e11",
          backgroundImage: `radial-gradient(90% 70% at 50% -10%, ${accent}2b, transparent 60%), radial-gradient(70% 60% at 100% 110%, ${accent2}22, transparent 60%)`,
          fontFamily: "Cabinet Grotesk",
          color: "#f4f4f6",
        }}
      >
        <div
          style={{
            fontSize: 44,
            fontWeight: 800,
            backgroundImage: `linear-gradient(110deg, ${accent} 20%, ${accent2} 80%)`,
            backgroundClip: "text",
            color: "transparent",
            transform: "rotate(-2deg)",
          }}
        >
          decider
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 18,
            maxWidth: 1000,
          }}
        >
          {kicker && revealed && (
            <div style={{ fontSize: 30, color: "#8f8f9c" }}>{kicker}</div>
          )}
          {kicker && !revealed && (
            <div
              style={{
                fontSize: 30,
                color: "#8f8f9c",
                textTransform: "uppercase",
                letterSpacing: 6,
              }}
            >
              {kicker}
            </div>
          )}
          {revealed && (
            <div
              style={{
                fontSize: 30,
                fontWeight: 800,
                color: accent,
                textTransform: "uppercase",
                letterSpacing: 6,
              }}
            >
              {peek.mode === "bracket" ? "The champion" : "The winner"}
            </div>
          )}
          <div
            style={{
              fontSize: headlineSize,
              fontWeight: 800,
              lineHeight: 1.05,
            }}
          >
            {headline}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ fontSize: 30, color: "#8f8f9c" }}>{footer}</div>
          {peek && (
            <div
              style={{
                display: "flex",
                fontSize: 40,
                fontWeight: 700,
                letterSpacing: 12,
                color: accent,
                border: "2px solid rgba(255,255,255,0.14)",
                borderRadius: 20,
                padding: "10px 28px",
                backgroundColor: "#17171c",
              }}
            >
              {code.toUpperCase()}
            </div>
          )}
        </div>
      </div>
    ),
    {
      ...size,
      // Questions WILL contain 🍕; without this, satori drops the glyphs.
      emoji: "twemoji",
      fonts: [
        {
          name: "Cabinet Grotesk",
          data: await font("CabinetGrotesk-Bold.ttf"),
          weight: 700,
        },
        {
          name: "Cabinet Grotesk",
          data: await font("CabinetGrotesk-Extrabold.ttf"),
          weight: 800,
        },
      ],
    },
  );
}
