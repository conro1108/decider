import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

/**
 * The home-screen stamp. Full bleed — iOS masks its own corners, so no
 * pre-rounding and no transparency — with the wordmark stamp's anatomy:
 * ink frame, room-green pass off register, Cabinet Grotesk "d".
 */
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default async function AppleIcon() {
  const font = await readFile(
    join(process.cwd(), "lib", "fonts", "CabinetGrotesk-Extrabold.ttf"),
  );
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#f3eee2",
        }}
      >
        <div
          style={{
            display: "flex",
            position: "relative",
            transform: "rotate(-7deg)",
          }}
        >
          <div
            style={{
              position: "absolute",
              left: 6,
              top: 6,
              right: -6,
              bottom: -6,
              border: "8px solid #00a05c",
              borderRadius: 20,
            }}
          />
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 112,
              height: 104,
              border: "8px solid #1c180f",
              borderRadius: 20,
              fontFamily: "Cabinet Grotesk",
              fontSize: 76,
              color: "#1c180f",
              paddingBottom: 10,
            }}
          >
            d
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Cabinet Grotesk", data: font, weight: 800 }] },
  );
}
