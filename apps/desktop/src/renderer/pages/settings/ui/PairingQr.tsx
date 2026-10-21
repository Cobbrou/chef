import { IconHourglass } from "@central-icons-react/round-outlined-radius-3-stroke-2/IconHourglass";
import { useMemo } from "react";

import { qrMatrix } from "../lib/qr";

export function PairingQr({ link, expired }: { link: string; expired: boolean }) {
  const { size, path } = useMemo(() => qrMatrix(link), [link]);

  return (
    <div className="relative size-56 shrink-0 overflow-hidden rounded-xl" data-testid="pairing-qr">
      <svg
        role="img"
        aria-label={expired ? "Expired pairing QR code" : "Pairing QR code"}
        viewBox={`0 0 ${size} ${size}`}
        shapeRendering="crispEdges"
        className={`size-full transition-opacity duration-200 motion-reduce:transition-none ${expired ? "opacity-15" : ""}`}
      >
        {/* oxlint-disable-next-line shadcn/no-raw-colors -- cameras need dark modules on a white tile in every theme */}
        <rect width={size} height={size} fill="white" />
        {/* oxlint-disable-next-line shadcn/no-raw-colors -- cameras need dark modules on a white tile in every theme */}
        <path d={path} fill="black" />
      </svg>
      {expired && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-muted/90 text-sm text-foreground">
          <IconHourglass aria-hidden="true" className="size-6" />
          Expired
        </div>
      )}
    </div>
  );
}
