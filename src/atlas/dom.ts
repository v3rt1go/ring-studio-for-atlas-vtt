// Atlas VTT's DOM names Ring Studio uses, as Atlas 0.22.1 has them. Plain constants with no Obsidian import, so code
// tested outside Obsidian can use them. Re-check each against Atlas' source after an Atlas release.

/** Atlas' classes for an Obsidian modal (`ATLAS_NATIVE_MODAL_CLASSES`): its close control and title look like Atlas' windows. */
export const NATIVE_MODAL_CLASSES = ['atlas-vtt-plugin', 'atlas-native-modal'] as const;

/**
 * Atlas' token creator (Create token, Edit token; `TokenCreator.tsx`, `token-creator/TokenPreviewCard.tsx`). A card's
 * names are only searched inside its card: the rail ("for all") has a Token ring switch of its own.
 */
export const CREATOR = {
  root: '.atlas-token-creator',
  /** Carries the drop handlers (`useFileDrop`). */
  window: '.atlas-token-creator__window',
  /** The left column: image sources, collection, tags (`TokenCreatorRail`). */
  rail: '.atlas-token-creator__rail',
  /** Create token's image sources; Edit token has none. */
  source: '.atlas-token-creator__source',
  card: '.atlas-token-card.atlas-token-card--token',
  /** The card's picture and its buttons; dragging, wheeling and double-clicking it move the crop. */
  cardArt: '.atlas-token-card__art',
  /** Shows the card's picture as a CSS `background-image`. */
  cardImage: '.atlas-token-card__image',
  cardName: '.atlas-token-card__name',
  cardRing: '.atlas-token-ring-toggle[role=switch]',
  cardRemove: '.atlas-token-card__remove',
  /** The card's menus (`ObsidianMenuDropdown`), the size menu among them. */
  cardMenu: '.atlas-obsidian-menu-dropdown',
} as const;

/** Atlas' secondary button, as the card's Token ring switch has it. */
export const CREATOR_BUTTON = ['btn', 'btn--secondary'] as const;
