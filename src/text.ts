// Wording shared by the Notices.

/** `count` with `word`, plural unless one: "1 image", "3 images". */
export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/** What went wrong, for a Notice. */
export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
