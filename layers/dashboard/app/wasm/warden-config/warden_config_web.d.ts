/* tslint:disable */
/* eslint-disable */

/**
 * `raw`: one inline table, added as a new `[[…]]` entry at the end of
 * the list at the path. Answers `{text, index}` or `{error}`.
 */
export function append(text: string, path_json: string, raw: string): string;

/**
 * `files_json`: `{"warden.toml": "…", …}`. Answers a JSON list of
 * `{file, key, message}`, empty when the files pass.
 */
export function check(files_json: string): string;

/**
 * The value at the path as TOML text, or `null`.
 */
export function get(text: string, path_json: string): string;

/**
 * `note`: the comment to write after the value at the path, or
 * undefined to take it away. Answers `{text, before: null}` or `{error}`.
 */
export function note(text: string, path_json: string, note?: string | null): string;

/**
 * `path_json`: `["channels", "tickets"]`. `raw`: TOML text, or
 * undefined to remove the value. Answers `{text, before}` or `{error}`.
 */
export function set(text: string, path_json: string, raw?: string | null): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly append: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number];
    readonly check: (a: number, b: number) => [number, number];
    readonly get: (a: number, b: number, c: number, d: number) => [number, number];
    readonly note: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number];
    readonly set: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number];
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
