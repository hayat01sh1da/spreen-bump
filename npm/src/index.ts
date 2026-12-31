/**
 * Bumps what a Node.js project pins — the falcon's stoop, then the preen: moves
 * the Node.js runtime and the packages to their newest releases and writes a
 * pull request description that explains every change.
 */
export { Client } from './client.ts';
export type { ClientOptions } from './client.ts';
export { SpreenBumpError } from './error.ts';
export { Repository } from './repository.ts';
export { renderReport as renderRuntimeReport } from './runtime/report.ts';
export { Update as RuntimeUpdate } from './runtime/update.ts';
export { VERSION } from './version.ts';
