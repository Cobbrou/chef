import { encode } from "uqr";

export type QrMatrix = { readonly size: number; readonly path: string };

export function qrMatrix(text: string, border = 4): QrMatrix {
  const { data, size } = encode(text, { ecc: "M", border });
  const segments: string[] = [];

  for (const [y, row] of data.entries()) {
    let x = 0;

    while (x < row.length) {
      if (!row[x]) {
        x++;

        continue;
      }

      const start = x;

      while (row[x]) x++;
      segments.push(`M${start} ${y}h${x - start}v1h${start - x}z`);
    }
  }

  return { size, path: segments.join("") };
}
