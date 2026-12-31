/**
 * Bumps what a Node.js project pins — the falcon's stoop, then the preen: moves
 * the Node.js runtime and the packages to their newest releases and writes a
 * pull request description that explains every change.
 */
export { CLI } from './cli.ts';
export { Client } from './client.ts';
export type { ClientOptions } from './client.ts';
export { SpreenBumpError } from './error.ts';
export { Registry } from './package/registry.ts';
export { renderReport as renderPackageReport } from './package/report.ts';
export { Update as PackageUpdate } from './package/update.ts';
export { Repository } from './repository.ts';
export { renderReport as renderRuntimeReport } from './runtime/report.ts';
export { Update as RuntimeUpdate } from './runtime/update.ts';
export type { Output, Streams } from './streams.ts';
export { VERSION } from './version.ts';
