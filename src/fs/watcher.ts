/**
 * Realtime Filesystem Watcher (SPEC-008)
 * Monitora diretório atual, diretório pai e subdiretório de preview em tempo real
 * usando `node:fs` nativo com debounce, maxWait contra rajadas contínuas e degradação segura.
 */

import fs, { type FSWatcher } from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';

export type WatchScope = 'current' | 'parent' | 'preview';

export interface WatchTargets {
  readonly currentDir: string;
  readonly parentDir?: string | null;
  readonly previewDir?: string | null;
}

export interface DirectoryChangeBatch {
  readonly scopes: ReadonlySet<WatchScope>;
}

export interface DirectoryWatcherOptions {
  readonly debounceMs?: number;
  readonly maxWaitMs?: number;
  readonly onChange: (batch: DirectoryChangeBatch) => void;
  readonly onError?: (scope: WatchScope, error: Error) => void;
  readonly watchImpl?: typeof fs.watch;
}

export interface ResolvedDirectoryFallback {
  readonly dirPath: string;
  readonly fellBack: boolean;
}

interface WatchSlot {
  dirPath: string;
  watcher: FSWatcher;
}

const DEFAULT_DEBOUNCE_MS = 150;
const DEFAULT_MAX_WAIT_MS = 600;

/**
 * Resolve o índice de seleção após recarga mantendo o foco no mesmo item pelo nome,
 * ou ajustando com clamp seguro caso o item tenha sido removido externamente.
 */
export function resolveNextSelectedIndex(
  entries: ReadonlyArray<{ readonly name: string }>,
  focusEntryName?: string,
  fallbackIndex = 0
): number {
  if (entries.length === 0) return 0;
  if (focusEntryName) {
    const idx = entries.findIndex((entry) => entry.name === focusEntryName);
    if (idx >= 0) return idx;
  }
  const safeFallback = Number.isFinite(fallbackIndex) ? Math.max(0, Math.floor(fallbackIndex)) : 0;
  return Math.min(safeFallback, entries.length - 1);
}

/**
 * Garante que o diretório informado ainda existe; caso tenha sido removido externamente,
 * sobe para o diretório ancestral existente mais próximo.
 */
export async function resolveExistingDirectory(dirPath: string): Promise<ResolvedDirectoryFallback> {
  const initial = path.resolve(dirPath);
  let candidate = initial;

  for (let depth = 0; depth < 64; depth++) {
    try {
      const stat = await fsPromises.stat(candidate);
      if (stat.isDirectory()) {
        return { dirPath: candidate, fellBack: candidate !== initial };
      }
    } catch {
      // Diretório ausente ou inacessível: tenta subir para o ancestral
    }

    const parent = path.dirname(candidate);
    if (parent === candidate) {
      return { dirPath: candidate, fellBack: candidate !== initial };
    }
    candidate = parent;
  }

  return { dirPath: candidate, fellBack: candidate !== initial };
}

export class DirectoryWatcher {
  private readonly debounceMs: number;
  private readonly maxWaitMs: number;
  private readonly onChange: (batch: DirectoryChangeBatch) => void;
  private readonly onError?: (scope: WatchScope, error: Error) => void;
  private readonly watchImpl: typeof fs.watch;

  private readonly slots = new Map<WatchScope, WatchSlot>();
  private readonly pendingScopes = new Set<WatchScope>();
  private debounceTimer: NodeJS.Timeout | null = null;
  private maxWaitTimer: NodeJS.Timeout | null = null;
  private closed = false;

  constructor(options: DirectoryWatcherOptions) {
    this.debounceMs = Math.max(20, options.debounceMs ?? DEFAULT_DEBOUNCE_MS);
    this.maxWaitMs = Math.max(this.debounceMs, options.maxWaitMs ?? DEFAULT_MAX_WAIT_MS);
    this.onChange = options.onChange;
    this.onError = options.onError;
    this.watchImpl = options.watchImpl ?? fs.watch;
  }

  public updateTargets(targets: WatchTargets): void {
    if (this.closed) return;

    const normalizedCurrent = path.resolve(targets.currentDir);
    const normalizedParent = targets.parentDir ? path.resolve(targets.parentDir) : null;
    const normalizedPreview = targets.previewDir ? path.resolve(targets.previewDir) : null;

    this.syncSlot('current', normalizedCurrent);
    this.syncSlot(
      'parent',
      normalizedParent && normalizedParent !== normalizedCurrent ? normalizedParent : null
    );
    this.syncSlot(
      'preview',
      normalizedPreview && normalizedPreview !== normalizedCurrent && normalizedPreview !== normalizedParent
        ? normalizedPreview
        : null
    );
  }

  public getActiveTargets(): Partial<Record<WatchScope, string>> {
    const result: Partial<Record<WatchScope, string>> = {};
    for (const [scope, slot] of this.slots.entries()) {
      result[scope] = slot.dirPath;
    }
    return result;
  }

  public close(): void {
    this.closed = true;
    this.clearTimers();
    this.pendingScopes.clear();
    for (const scope of Array.from(this.slots.keys())) {
      this.closeSlot(scope);
    }
  }

  private syncSlot(scope: WatchScope, targetDir: string | null): void {
    const existing = this.slots.get(scope);
    if (!targetDir) {
      if (existing) this.closeSlot(scope);
      return;
    }

    if (existing && existing.dirPath === targetDir) {
      return;
    }

    if (existing) {
      this.closeSlot(scope);
    }

    try {
      const watcher = this.watchImpl(targetDir, { persistent: false, recursive: false }, () => {
        this.scheduleChange(scope);
      });

      watcher.on('error', (err) => {
        const error = err instanceof Error ? err : new Error(String(err));
        this.closeSlot(scope);
        this.onError?.(scope, error);
        if (scope === 'current') {
          this.scheduleChange('current');
        }
      });

      this.slots.set(scope, { dirPath: targetDir, watcher });
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.onError?.(scope, error);
    }
  }

  private closeSlot(scope: WatchScope): void {
    const slot = this.slots.get(scope);
    if (!slot) return;
    this.slots.delete(scope);
    try {
      slot.watcher.close();
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.onError?.(scope, error);
    }
  }

  private scheduleChange(scope: WatchScope): void {
    if (this.closed) return;
    this.pendingScopes.add(scope);

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.flushChanges();
    }, this.debounceMs);

    if (!this.maxWaitTimer) {
      this.maxWaitTimer = setTimeout(() => {
        this.flushChanges();
      }, this.maxWaitMs);
    }
  }

  private flushChanges(): void {
    this.clearTimers();
    if (this.closed || this.pendingScopes.size === 0) return;

    const scopes = new Set(this.pendingScopes);
    this.pendingScopes.clear();
    this.onChange({ scopes });
  }

  private clearTimers(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.maxWaitTimer) {
      clearTimeout(this.maxWaitTimer);
      this.maxWaitTimer = null;
    }
  }
}
