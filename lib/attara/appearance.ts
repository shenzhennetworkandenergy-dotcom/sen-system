// The storefront reads the same attara_pages record. Keep the default in sync with appearance.js.
export const defaultBackground = "#06271f";
export function isBackground(value: string) {
  return /^#[0-9a-f]{6}$/i.test(value);
}

export function appearance(value?: string | null, photo?: string | null) {
  const colour = value && isBackground(value) ? value.toLowerCase() : defaultBackground;
  const [r, g, b] = [1, 3, 5].map(i => {
    const x = parseInt(colour.slice(i, i + 2), 16) / 255;
    return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
  });
  const luma = .2126 * r + .7152 * g + .0722 * b;
  return {
    colour,
    tone: luma > .179 ? "light" : "dark",
    contrast: luma > .075 && luma < .39 ? "high" : "normal",
    image: photo ? `url("${encodeURI(photo).replaceAll('"', '%22')}")` : "none",
  };
}
