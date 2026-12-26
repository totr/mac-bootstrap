// Colours and illustrations from ../assets/odin-commands.svg.
export const roles = {
  Odin: "#c5a5ff",
  Huginn: "#77d5ff",
  Muninn: "#ffb467",
  Mimir: "#60e1bc",
}
export type Role = keyof typeof roles
export const runes = { Odin: "ᛟ", Huginn: "ᚺ", Muninn: "ᛗ", Mimir: "ᛚ" }

export type Artwork = Role | "wordmark" | "tree"
export type Placement = {
  name: Artwork
  x: number
  y: number
  width: number
  height: number
}

// OpenTUI resets the cells under Kitty images to the terminal default. Resolve
// the PNG's straight alpha against the card before OpenTUI resizes the pixels.
export function compositePortrait(
  { data, width, height, stride }: { data: Uint8Array; width: number; height: number; stride: number },
  background: readonly number[],
) {
  for (let y = 0; y < height; y++) {
    for (let i = y * stride; i < y * stride + width * 4; i += 4) {
      const alpha = data[i + 3]
      if (alpha === 255) continue
      for (let c = 0; c < 3; c++) {
        data[i + c] = Math.round((data[i + c] * alpha + background[c] * (255 - alpha)) / 255)
      }
      data[i + 3] = 255
    }
  }
}

// Fit the 1:1 medallions and 500:288 landscape panels into terminal cells.
export function fitImage(name: Artwork, x: number, y: number, w: number, h: number): Placement {
  const aspect = name === "wordmark" || name === "tree" ? 500 / 288 : 1
  const height = Math.min(h, Math.round(w / (2 * aspect)))
  const width = Math.min(w, Math.round(2 * height * aspect))
  return {
    name, width, height,
    x: x + Math.floor((w - width) / 2),
    y: y + Math.floor((h - height) / 2),
  }
}

export function mix(a: string, b: string, amount: number) {
  const t = Math.max(0, Math.min(1, amount))
  const from = parseInt(a.slice(1), 16)
  const to = parseInt(b.slice(1), 16)
  const channel = (n: number) => Math.round(((from >> n) & 255) * (1 - t) + ((to >> n) & 255) * t)
  return "#" + ((channel(16) << 16) | (channel(8) << 8) | channel(0)).toString(16).padStart(6, "0")
}
