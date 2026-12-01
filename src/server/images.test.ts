import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { loadFile } from "./storage";
import { processStickerImage, sniff } from "./images";

const png = (color: string, alpha = 1) =>
  sharp({ create: { width: 300, height: 300, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([
      {
        input: Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><circle cx="150" cy="150" r="120" fill="${color}" fill-opacity="${alpha}"/></svg>`,
        ),
      },
    ])
    .png()
    .toBuffer();

const asFile = (buf: Buffer, name: string, type: string) => new File([new Uint8Array(buf)], name, { type });

describe("imágenes", () => {
  it("detecta el formato real por los bytes", async () => {
    expect(sniff(await png("red"))).toBe("png");
    expect(sniff(Buffer.from("no soy una imagen, aunque me llame .png"))).toBeNull();
  });

  it("rechaza archivos que no son imágenes aunque digan .png", async () => {
    await expect(processStickerImage(asFile(Buffer.from("<html>hola</html> relleno relleno"), "trucho.png", "image/png"))).rejects.toThrow(
      /no es una imagen/,
    );
  });

  it("conserva la transparencia", async () => {
    const out = await processStickerImage(asFile(await png("#f5b301"), "sticker.png", "image/png"));
    expect(out.animated).toBe(false);
    const meta = await sharp(await loadFile(out.urlFull)).metadata();
    expect(meta.hasAlpha).toBe(true);
    expect(meta.format).toBe("webp");
    const small = await sharp(await loadFile(out.urlPng)).metadata();
    expect(small.format).toBe("png");
    expect(small.width).toBeLessThanOrEqual(160);
  });

  it("conserva la animación", async () => {
    const frames = await Promise.all([png("red"), png("blue"), png("green")]);
    const gif = await sharp(frames, { join: { animated: true } }).gif({ delay: [200, 200, 200] }).toBuffer();
    const out = await processStickerImage(asFile(gif, "animado.gif", "image/gif"));
    expect(out.animated).toBe(true);
    const meta = await sharp(await loadFile(out.urlFull), { animated: true }).metadata();
    expect(meta.pages).toBe(3);
  });
});
