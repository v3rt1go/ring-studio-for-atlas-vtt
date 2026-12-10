// Atlas VTT's map files (`.atlasmap`), as Atlas 0.22.1 writes them: `{ state: { objects: { tokens } }, version }`
// (`services/MapPersistence.ts`, `isPersistedMapEnvelope`). Plain functions with no Obsidian import, so they are tested.

/** A placed token's fields Ring Studio reads; an open map's store holds its tokens the same way. */
export interface PlacedToken {
  imagePath?: string;
  showRing?: boolean;
}

export type PlacedTokens = Record<string, PlacedToken>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The parsed file and its tokens, or null where it isn't a map file this Atlas wrote. */
function tokensOf(content: string): { data: unknown; tokens: PlacedTokens } | null {
  const data: unknown = JSON.parse(content);
  if (!isRecord(data) || (data.version !== undefined && typeof data.version !== 'number')) return null;
  const objects = isRecord(data.state) ? data.state.objects : undefined;
  const tokens = isRecord(objects) ? objects.tokens : undefined;
  return isRecord(tokens) ? { data, tokens: tokens as PlacedTokens } : null;
}

/** The map file with every token placed with `imagePath` given no Atlas ring; null when none of them changes. */
export function mapWithoutRing(content: string, imagePath: string): string | null {
  const map = tokensOf(content);
  const ringed = map ? Object.values(map.tokens).filter((token) => token.imagePath === imagePath && token.showRing !== false) : [];
  if (!map || !ringed.length) return null;
  for (const token of ringed) token.showRing = false;
  return JSON.stringify(map.data, null, 2);
}
