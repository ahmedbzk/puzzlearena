/**
 * A private room's own picture: scaled and cropped to the online 4:3 board, sent to the
 * server as a small JPEG so every player in the room draws the same puzzle.
 */
const W = 1024;
const H = 768;

/** Cover-crops an image into a 4:3 JPEG data URL (about 100-250 KB). */
export function roomPictureData(img: HTMLImageElement): string {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  drawCover(canvas.getContext('2d')!, img, W, H);
  return canvas.toDataURL('image/jpeg', 0.82);
}

/** Loads a data URL into an image. */
export async function loadPicture(data: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = data;
  await img.decode();
  return img;
}

/** The picture drawn to the puzzle's own size (like createArtCanvas for the stock pictures). */
export function pictureCanvas(img: HTMLImageElement, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  drawCover(canvas.getContext('2d')!, img, width, height);
  return canvas;
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number): void {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, w, h);
}
