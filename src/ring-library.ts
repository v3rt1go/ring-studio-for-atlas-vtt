// The rings the Studio offers (docs/design.md, "Rings"): the two Ring Studio ships, then the vault's. The Atlas ring is Atlas
// VTT's `src/app/assets/token-ring.webp` (commit a0eb5c2), an original work by Atlas VTT's author under AGPL-3.0,
// copied unchanged (THIRD_PARTY_NOTICES.md).
import { requestUrl, type App, type TFile } from 'obsidian';
import atlasRing from './atlas-ring.webp';
import { madeFolder } from './recipes.ts';
import { foundryFootprint, freeName, ringEdges, ringJson, ringShape, uploadKind, type RingShape } from './rings.ts';

export type RingDesign =
  | { id: string; name: string; url: string; shape: RingShape }
  /** The plain band, drawn in code. */
  | { id: string; name: string; url: null };

/** The Atlas ring first: the default. Its 1024 px image is the ring's outer edge; opaque all round from 0.775 out. */
export const RINGS: readonly RingDesign[] = [
  { id: 'atlas', name: 'Atlas ring', url: atlasRing, shape: { frame: { x: 0, y: 0, w: 1024, h: 1024 }, outer: 1, inner: 0.775 } },
  { id: 'plain', name: 'Plain band', url: null },
];

const RING_IMAGES = new Set(['png', 'webp']);

/** The sample rings in this plugin's repository (`rings/`), each a `.webp` and its `.json`. */
export const SAMPLE_RINGS = ['Aged brass', 'Brushed silver', 'Forged steel'] as const;
const SAMPLES_URL = 'https://raw.githubusercontent.com/v3rt1go/ring-studio-for-atlas-vtt/main/rings/';

/** Every ring image in `<Ring Studio folder>/Rings/`, by vault path; nothing read. */
export function vaultRingFiles(app: App, studioFolder: string): TFile[] {
  return app.vault.getFiles().filter((file) => file.path.startsWith(`${studioFolder}/Rings/`) && RING_IMAGES.has(file.extension));
}

/**
 * Downloads the sample rings into `<Ring Studio folder>/Rings/`, skipping any whose image is already there, so nothing
 * is overwritten. Returns how many it added.
 */
export async function downloadSampleRings(app: App, studioFolder: string): Promise<number> {
  const folder = await madeFolder(app, `${studioFolder}/Rings`);
  let added = 0;
  for (const name of SAMPLE_RINGS) {
    if (app.vault.getFileByPath(`${folder}/${name}.webp`)) continue;
    const get = async (extension: string): Promise<ArrayBuffer> => (await requestUrl(`${SAMPLES_URL}${encodeURIComponent(name)}.${extension}`)).arrayBuffer;
    const [image, json] = await Promise.all([get('webp'), get('json')]);
    // the .json first: an image without its .json would have its edges detected and a .json written over the download
    if (!app.vault.getFileByPath(`${folder}/${name}.json`)) await app.vault.createBinary(`${folder}/${name}.json`, json);
    await app.vault.createBinary(`${folder}/${name}.webp`, image);
    added++;
  }
  return added;
}

/** The image's pixels at its own size. */
async function pixelsOf(blob: Blob): Promise<ImageData> {
  const image = await createImageBitmap(blob);
  const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
  if (!context) throw new Error('No 2D canvas');
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, image.width, image.height);
  image.close();
  return pixels;
}

/** A ring image's shape for a token of `footprint` from the `.json` beside it, which is written from its transparency when missing. */
async function shapeOf(app: App, file: TFile, footprint: number): Promise<RingShape | null> {
  const path = `${file.path.slice(0, -file.extension.length)}json`;
  const json = app.vault.getFileByPath(path);
  if (json) return ringShape(JSON.parse(await app.vault.read(json)), footprint);
  const pixels = await pixelsOf(new Blob([await app.vault.readBinary(file)]));
  const edges = ringEdges(pixels);
  if (!edges) return null;
  const generated = ringJson(edges, pixels.width, pixels.height);
  await app.vault.create(path, JSON.stringify(generated, null, 2));
  return ringShape(generated);
}

/**
 * Every ring image in `<Ring Studio folder>/Rings/`, the folder made when missing, shaped for a token of `size` (Atlas' cells
 * across): a Foundry ring set gives the frame drawn for that size. One Ring Studio can't read is skipped.
 */
export async function vaultRings(app: App, studioFolder: string, size: number): Promise<RingDesign[]> {
  await madeFolder(app, `${studioFolder}/Rings`);
  const files = vaultRingFiles(app, studioFolder);
  const rings: RingDesign[] = [];
  for (const file of files.sort((a, b) => a.path.localeCompare(b.path))) {
    const ring = await vaultRing(app, file, size);
    if (ring) rings.push(ring);
  }
  return rings;
}

/** A ring image of the vault shaped for a token of `size`; null, with a console warning, where Ring Studio can't read it. */
async function vaultRing(app: App, file: TFile, size: number): Promise<RingDesign | null> {
  try {
    const shape = await shapeOf(app, file, foundryFootprint(size));
    if (shape) return { id: file.path, name: file.basename, url: app.vault.getResourcePath(file), shape };
    console.warn(`Ring Studio: no ring found in ${file.path}`);
  } catch (error) {
    console.warn(`Ring Studio: could not read the ring ${file.path}`, error);
  }
  return null;
}

/** The pixels as a WebP in Chromium's lossless mode (quality 1), or null where WebP can't hold them (over 16383 px a side). */
async function losslessWebp(pixels: ImageData): Promise<ArrayBuffer | null> {
  if (pixels.width > 16383 || pixels.height > 16383) return null;
  const canvas = new OffscreenCanvas(pixels.width, pixels.height);
  canvas.getContext('2d')?.putImageData(pixels, 0, 0);
  return (await canvas.convertToBlob({ type: 'image/webp', quality: 1 })).arrayBuffer();
}

/** A ring set's `.json` naming its sheet `image`, as Foundry reads it; the text as it came where it names none. */
function withSheetName(json: unknown, text: string, image: string): string {
  const meta = (json as { meta?: unknown } | undefined)?.meta;
  if (typeof meta !== 'object' || meta === null || !('image' in meta)) return text;
  return JSON.stringify({ ...(json as object), meta: { ...meta, image } }, null, 2);
}

/**
 * Upload ring…: one ring image, with its ring set's `.json` if it has one, copied into `<Ring Studio folder>/Rings/` under a
 * name no ring there has. The ring, shaped for a token of `size`, or null; and a line for the user saying what was found.
 */
export async function uploadRing(app: App, studioFolder: string, size: number, files: readonly File[]): Promise<{ ring: RingDesign | null; message: string }> {
  const extension = (file: File): string => file.name.split('.').pop()?.toLowerCase() ?? '';
  const images = files.filter((file) => RING_IMAGES.has(extension(file)));
  const jsons = files.filter((file) => extension(file) === 'json');
  if (images.length !== 1 || jsons.length > 1 || images.length + jsons.length !== files.length) {
    return { ring: null, message: 'Choose one ring image (PNG or WebP), and its .json if it has one.' };
  }
  const [image] = images;
  const text = await jsons[0]?.text();
  let json: unknown;
  try {
    json = text === undefined ? undefined : JSON.parse(text);
  } catch {
    return { ring: null, message: `${jsons[0].name} isn't a ring set's .json.` };
  }
  const pixels = await pixelsOf(image);
  const found = uploadKind(json, pixels);
  if (found.kind === 'sheet') return { ring: null, message: 'This looks like a ring set; add its .json too.' };
  if (found.kind === 'none') return { ring: null, message: text === undefined ? 'No ring found in this image.' : `${jsons[0].name} isn't a ring set's .json.` };
  const folder = await madeFolder(app, `${studioFolder}/Rings`);
  const wanted = image.name.slice(0, -extension(image).length - 1);
  // a PNG is kept as a WebP of the same size, so a ring set's frames still line up; lossless but for the colour of
  // see-through edge pixels, which the canvas keeps premultiplied by alpha (docs/design.md)
  const data = extension(image) === 'png' ? await losslessWebp(pixels) : null;
  const saved = data ? 'webp' : extension(image);
  const name = freeName(wanted, (candidate) => app.vault.getAbstractFileByPath(`${folder}/${candidate}.${saved}`) !== null
    || app.vault.getAbstractFileByPath(`${folder}/${candidate}.json`) !== null);
  if (text !== undefined) await app.vault.create(`${folder}/${name}.json`, data ? withSheetName(json, text, `${name}.webp`) : text);
  const file = await app.vault.createBinary(`${folder}/${name}.${saved}`, data ?? await image.arrayBuffer());
  const ring = await vaultRing(app, file, size);
  const what = found.kind === 'set'
    ? `Ring set: ${found.sizes} size${found.sizes === 1 ? '' : 's'}${found.backgrounds ? ', with backgrounds' : ''}.`
    : `Ring found: inner edge ${found.inner.toFixed(2)} of the image.`;
  return { ring, message: `${what}${name === wanted ? '' : ` Saved as ${name}.`}` };
}
