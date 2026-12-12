import { ImageResponse } from "next/og";

// Favicon for Aharoni & Aharoni: navy tile, gold scales. Next.js
// renders this at build time and injects <link rel="icon">.

export const runtime = "edge";
export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#1e3a5f",
          borderRadius: 6,
        }}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#f3e6c8"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 3v18" />
          <path d="M8 7h8" />
          <path d="M8 7 5 13a3.5 3.5 0 0 0 7 0Z" />
          <path d="M16 7 13 13a3.5 3.5 0 0 0 7 0Z" />
          <path d="M6 21h12" />
        </svg>
      </div>
    ),
    { ...size },
  );
}
