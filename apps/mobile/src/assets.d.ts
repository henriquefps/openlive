// SPDX-License-Identifier: AGPL-3.0-only

/** A picture bundled by Metro: the number Image takes as its source. */
declare module '*.png' {
  const source: number;
  export default source;
}
