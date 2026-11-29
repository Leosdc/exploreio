import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type fsNode from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  DirectoryWatcher,
  resolveExistingDirectory,
  resolveNextSelectedIndex,
  type DirectoryChangeBatch,
  type WatchScope,
} from '../fs/watcher.js';

async function makeTempDir(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'exploreio-watch-'));
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 3000,
  pollMs = 25
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
  return predicate();
}

test('resolveNextSelectedIndex preserva item selecionado pelo nome e faz clamp seguro', () => {
  const entries = [{ name: 'alpha.ts' }, { name: 'beta.ts' }, { name: 'gamma.ts' }];

  // Novo arquivo inserido antes de beta.ts -> mantém foco em beta.ts
  assert.equal(resolveNextSelectedIndex(entries, 'beta.ts', 0), 1);

  // Item removido -> usa fallbackIndex com clamp seguro
  assert.equal(resolveNextSelectedIndex(entries, 'removed.ts', 2), 2);
  assert.equal(resolveNextSelectedIndex(entries, 'removed.ts', 10), 2);
  assert.equal(resolveNextSelectedIndex(entries, undefined, -3), 0);

  // Diretório vazio
  assert.equal(resolveNextSelectedIndex([], 'beta.ts', 4), 0);
});

test('resolveExistingDirectory retorna diretório válido ou sobe ao ancestral existente', async () => {
  const root = await makeTempDir();
  const nested = path.join(root, 'a', 'b');
  await fs.mkdir(nested, { recursive: true });

  try {
    const ok = await resolveExistingDirectory(nested);
    assert.equal(ok.dirPath, path.resolve(nested));
    assert.equal(ok.fellBack, false);

    await fs.rm(nested, { recursive: true, force: true });

    const fallback = await resolveExistingDirectory(nested);
    assert.equal(fallback.dirPath, path.resolve(path.join(root, 'a')));
    assert.equal(fallback.fellBack, true);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('DirectoryWatcher detecta criação externa no diretório atual, pai e preview em tempo real', async () => {
  const parentDir = await makeTempDir();
  const currentDir = path.join(parentDir, 'workspace');
  const previewDir = path.join(currentDir, 'subpasta');
  await fs.mkdir(previewDir, { recursive: true });

  const batches: DirectoryChangeBatch[] = [];
  const watcher = new DirectoryWatcher({
    debounceMs: 40,
    maxWaitMs: 150,
    onChange: (batch) => batches.push(batch),
  });

  try {
    watcher.updateTargets({ currentDir, parentDir, previewDir });
    const targets = watcher.getActiveTargets();
    assert.equal(targets.current, path.resolve(currentDir));
    assert.equal(targets.parent, path.resolve(parentDir));
    assert.equal(targets.preview, path.resolve(previewDir));

    // 1. Criação externa no diretório atual
    await fs.writeFile(path.join(currentDir, 'novo.txt'), 'hello', 'utf8');
    assert.equal(
      await waitForCondition(() => batches.some((b) => b.scopes.has('current'))),
      true,
      'deveria detectar criação externa em currentDir'
    );

    // 2. Criação externa dentro da subpasta em preview
    batches.length = 0;
    await fs.writeFile(path.join(previewDir, 'inside.md'), '# oi', 'utf8');
    assert.equal(
      await waitForCondition(() => batches.some((b) => b.scopes.has('preview'))),
      true,
      'deveria detectar criação externa em previewDir'
    );

    // 3. Criação externa no diretório pai
    batches.length = 0;
    await fs.writeFile(path.join(parentDir, 'sibling.json'), '{}', 'utf8');
    assert.equal(
      await waitForCondition(() => batches.some((b) => b.scopes.has('parent'))),
      true,
      'deveria detectar criação externa em parentDir'
    );
  } finally {
    watcher.close();
    await fs.rm(parentDir, { recursive: true, force: true });
  }
});

test('DirectoryWatcher coalesce rajada de eventos via debounce e respeita maxWaitMs', async () => {
  const listeners = new Map<string, () => void>();
  const closedDirs: string[] = [];

  const mockWatch = ((dir: fsNode.PathLike, _opts: unknown, cb?: () => void) => {
    const emitter = new EventEmitter() as fsNode.FSWatcher;
    const key = String(dir);
    if (cb) listeners.set(key, cb);
    emitter.close = () => {
      closedDirs.push(key);
      listeners.delete(key);
    };
    return emitter;
  }) as unknown as typeof fsNode.watch;

  const batches: DirectoryChangeBatch[] = [];
  const watcher = new DirectoryWatcher({
    debounceMs: 50,
    maxWaitMs: 120,
    watchImpl: mockWatch,
    onChange: (batch) => batches.push(batch),
  });

  const dir = path.resolve(os.tmpdir(), 'exploreio-mock-burst');
  watcher.updateTargets({ currentDir: dir });

  const trigger = listeners.get(dir);
  assert.ok(trigger, 'deveria registrar listener para currentDir');

  // Rajada de 20 eventos em sequência imediata -> coalesce em 1 único batch
  for (let i = 0; i < 20; i++) {
    trigger();
  }

  assert.equal(
    await waitForCondition(() => batches.length >= 1, 500, 10),
    true
  );
  await new Promise((resolve) => setTimeout(resolve, 90));
  assert.equal(batches.length, 1);
  assert.equal(batches[0]?.scopes.has('current'), true);

  // Encerramento limpo cancela timers pendentes e fecha handles
  batches.length = 0;
  trigger();
  watcher.close();
  await new Promise((resolve) => setTimeout(resolve, 90));
  assert.equal(batches.length, 0);
  assert.equal(closedDirs.includes(dir), true);
});

test('DirectoryWatcher degrada com segurança em falhas de fs.watch e sinaliza fallback em erro no current', async () => {
  const errors: Array<{ scope: WatchScope; message: string }> = [];
  const batches: DirectoryChangeBatch[] = [];
  let createdEmitter: EventEmitter | null = null;

  const mockWatch = ((dir: fsNode.PathLike, _opts: unknown, cb?: () => void) => {
    if (String(dir).includes('denied')) {
      throw new Error('EACCES: permission denied');
    }
    const emitter = new EventEmitter() as fsNode.FSWatcher;
    emitter.close = () => {};
    if (cb) emitter.on('change', cb);
    createdEmitter = emitter;
    return emitter;
  }) as unknown as typeof fsNode.watch;

  const watcher = new DirectoryWatcher({
    debounceMs: 30,
    maxWaitMs: 80,
    watchImpl: mockWatch,
    onChange: (batch) => batches.push(batch),
    onError: (scope, err) => errors.push({ scope, message: err.message }),
  });

  try {
    const currentDir = path.resolve(os.tmpdir(), 'exploreio-mock-ok');
    const deniedParent = path.resolve(os.tmpdir(), 'exploreio-mock-denied');

    watcher.updateTargets({ currentDir, parentDir: deniedParent });

    // Falha síncrona no parent não interrompe o watcher de current
    assert.equal(errors.some((e) => e.scope === 'parent' && e.message.includes('EACCES')), true);
    assert.equal(watcher.getActiveTargets().current, currentDir);

    // Erro assíncrono em current (ex.: pasta removida no Windows) dispara fallback check
    assert.ok(createdEmitter);
    (createdEmitter as EventEmitter).emit('error', new Error('EPERM: directory removed'));

    assert.equal(errors.some((e) => e.scope === 'current' && e.message.includes('EPERM')), true);
    assert.equal(
      await waitForCondition(() => batches.some((b) => b.scopes.has('current')), 500, 10),
      true,
      'erro no watcher current deve agendar verificação de fallback'
    );
  } finally {
    watcher.close();
  }
});
