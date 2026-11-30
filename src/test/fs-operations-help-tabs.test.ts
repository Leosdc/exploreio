/**
 * Testes Automatizados — Operações Seguras de FS & Modal de Ajuda em 5 Guias (SPEC-009)
 */

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { KeybindRegistry } from '../config/keybinds.js';
import {
  copyEntriesSafe,
  deleteEntriesSafe,
  moveEntriesSafe,
  renameEntrySafe,
} from '../fs/explorer.js';
import { getTheme, type ThemeName } from '../themes/palette.js';
import { stripAnsi } from '../tui/ansi.js';
import {
  HELP_TABS,
  getDefaultHelpTabForView,
  getHelpTabByNumber,
  getNextHelpTab,
  renderHelpModalOverlay,
} from '../tui/helpModal.js';

async function createTempWorkspace(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), 'exploreio-spec009-'));
}

test('copyEntriesSafe copia arquivos e pastas recursivamente e resolve colisões sem sobrescrever', async () => {
  const root = await createTempWorkspace();
  try {
    const srcDir = path.join(root, 'src');
    const dstDir = path.join(root, 'dst');
    await fs.mkdir(path.join(srcDir, 'nested'), { recursive: true });
    await fs.mkdir(dstDir, { recursive: true });

    const fileA = path.join(srcDir, 'notes.md');
    await fs.writeFile(fileA, '# Original', 'utf8');
    await fs.writeFile(path.join(srcDir, 'nested', 'inner.txt'), 'conteudo-interno', 'utf8');

    // Primeira cópia para dst
    const res1 = await copyEntriesSafe([fileA, path.join(srcDir, 'nested')], dstDir);
    assert.equal(res1.succeeded.length, 2);
    assert.equal(res1.failed.length, 0);
    assert.equal(await fs.readFile(path.join(dstDir, 'notes.md'), 'utf8'), '# Original');
    assert.equal(await fs.readFile(path.join(dstDir, 'nested', 'inner.txt'), 'utf8'), 'conteudo-interno');

    // Segunda cópia do mesmo arquivo gera sufixo -copy sem sobrescrever
    await fs.writeFile(fileA, '# Atualizado', 'utf8');
    const res2 = await copyEntriesSafe([fileA], dstDir);
    assert.equal(res2.succeeded.length, 1);
    assert.equal(res2.focusName, 'notes-copy.md');
    assert.equal(await fs.readFile(path.join(dstDir, 'notes.md'), 'utf8'), '# Original');
    assert.equal(await fs.readFile(path.join(dstDir, 'notes-copy.md'), 'utf8'), '# Atualizado');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('copyEntriesSafe e moveEntriesSafe bloqueiam copiar ou mover pasta para dentro de si mesma', async () => {
  const root = await createTempWorkspace();
  try {
    const parent = path.join(root, 'projeto');
    const child = path.join(parent, 'subpasta');
    await fs.mkdir(child, { recursive: true });

    const copySelf = await copyEntriesSafe([parent], child);
    assert.equal(copySelf.succeeded.length, 0);
    assert.equal(copySelf.failed.length, 1);
    assert.match(copySelf.failed[0]!.error ?? '', /dentro de si mesma/i);

    const moveSelf = await moveEntriesSafe([parent], child);
    assert.equal(moveSelf.succeeded.length, 0);
    assert.equal(moveSelf.failed.length, 1);
    assert.match(moveSelf.failed[0]!.error ?? '', /dentro de si mesma/i);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('moveEntriesSafe move itens entre pastas e bloqueia sobrescrita de destino existente', async () => {
  const root = await createTempWorkspace();
  try {
    const dirA = path.join(root, 'a');
    const dirB = path.join(root, 'b');
    await fs.mkdir(dirA, { recursive: true });
    await fs.mkdir(dirB, { recursive: true });

    const file1 = path.join(dirA, 'mover.ts');
    const file2 = path.join(dirA, 'conflito.ts');
    await fs.writeFile(file1, 'export const a = 1;', 'utf8');
    await fs.writeFile(file2, 'origem', 'utf8');
    await fs.writeFile(path.join(dirB, 'conflito.ts'), 'destino-protegido', 'utf8');

    const res = await moveEntriesSafe([file1, file2], dirB);
    assert.equal(res.succeeded.length, 1);
    assert.equal(res.failed.length, 1);
    assert.equal(res.focusName, 'mover.ts');

    // file1 movido e removido da origem
    assert.equal(await fs.readFile(path.join(dirB, 'mover.ts'), 'utf8'), 'export const a = 1;');
    await assert.rejects(() => fs.stat(file1));

    // file2 preservado em ambos os lados (sem sobrescrever destino)
    assert.equal(await fs.readFile(file2, 'utf8'), 'origem');
    assert.equal(await fs.readFile(path.join(dirB, 'conflito.ts'), 'utf8'), 'destino-protegido');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('renameEntrySafe valida nomes cross-OS e impede sobrescrita de item existente', async () => {
  const root = await createTempWorkspace();
  try {
    const fileA = path.join(root, 'alpha.txt');
    const fileB = path.join(root, 'beta.txt');
    await fs.writeFile(fileA, 'A', 'utf8');
    await fs.writeFile(fileB, 'B', 'utf8');

    // Rejeita separadores e nomes inválidos no Windows
    await assert.rejects(() => renameEntrySafe(fileA, 'sub/alpha.txt', 'linux'), /separadores/i);
    await assert.rejects(() => renameEntrySafe(fileA, 'CON.txt', 'win32'), /reservado/i);
    await assert.rejects(() => renameEntrySafe(fileA, 'bad<name>.txt', 'win32'), /não são permitidos/i);

    // Rejeita colisão com arquivo existente
    await assert.rejects(() => renameEntrySafe(fileA, 'beta.txt'), /Já existe/i);

    // Renomeia com sucesso
    const renamed = await renameEntrySafe(fileA, 'gamma.txt');
    assert.equal(renamed.focusName, 'gamma.txt');
    assert.equal(await fs.readFile(path.join(root, 'gamma.txt'), 'utf8'), 'A');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('deleteEntriesSafe remove múltiplos arquivos/pastas em lote e bloqueia raiz do sistema', async () => {
  const root = await createTempWorkspace();
  try {
    const file1 = path.join(root, 'um.txt');
    const dir1 = path.join(root, 'pasta');
    await fs.writeFile(file1, '1', 'utf8');
    await fs.mkdir(dir1, { recursive: true });
    await fs.writeFile(path.join(dir1, 'dentro.txt'), '2', 'utf8');

    const fsRoot = path.parse(root).root;
    const res = await deleteEntriesSafe([file1, dir1, fsRoot]);
    assert.equal(res.succeeded.length, 2);
    assert.equal(res.failed.length, 1);
    assert.match(res.failed[0]!.error ?? '', /raiz do sistema/i);

    await assert.rejects(() => fs.stat(file1));
    await assert.rejects(() => fs.stat(dir1));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('KeybindRegistry inclui ações de seleção, cópia, mover, colar e limpar sem conflitos', () => {
  const registry = new KeybindRegistry();
  assert.deepEqual(registry.getKeys('browser.toggleSelect'), ['space']);
  assert.deepEqual(registry.getKeys('browser.yankCopy'), ['Y', 'C']);
  assert.deepEqual(registry.getKeys('browser.yankMove'), ['x']);
  assert.deepEqual(registry.getKeys('browser.paste'), ['p']);
  assert.deepEqual(registry.getKeys('browser.clearSelection'), ['u']);
  assert.equal(registry.findConflicts().length, 0);
});

test('helpModal navega entre 5 guias via numerais/setas, respeita 3 temas e reflete binds customizados', () => {
  assert.equal(HELP_TABS.length, 5);
  assert.equal(getHelpTabByNumber('1'), 'browser');
  assert.equal(getHelpTabByNumber('2'), 'files');
  assert.equal(getHelpTabByNumber('3'), 'reader');
  assert.equal(getHelpTabByNumber('4'), 'vim');
  assert.equal(getHelpTabByNumber('5'), 'git');
  assert.equal(getHelpTabByNumber('9'), null);

  assert.equal(getNextHelpTab('browser', 1), 'files');
  assert.equal(getNextHelpTab('browser', -1), 'git');
  assert.equal(getNextHelpTab('git', 1), 'browser');

  assert.equal(getDefaultHelpTabForView('browser'), 'browser');
  assert.equal(getDefaultHelpTabForView('reader'), 'reader');
  assert.equal(getDefaultHelpTabForView('git'), 'git');

  const registry = new KeybindRegistry({
    browser: {
      yankMove: ['X'],
      paste: ['P'],
    },
  });

  const themes: ThemeName[] = ['midnight', 'parchment', 'nord'];
  for (const themeName of themes) {
    const theme = getTheme(themeName);
    for (const tab of HELP_TABS) {
      const lines = renderHelpModalOverlay({
        activeTab: tab.id,
        keybinds: registry,
        width: 90,
        height: 24,
        theme,
      });
      assert.ok(lines.length > 6, `Modal deve ter moldura completa na guia ${tab.id}`);
      assert.ok(lines.length <= 24, `Modal não pode estourar altura do terminal (got ${lines.length})`);
      const plain = lines.map(stripAnsi).join('\n');
      assert.match(plain, /1:Navegador/);
      assert.match(plain, /2:Arquivos/);
      assert.match(plain, /5:Git & Binds/);
      if (tab.id === 'files') {
        assert.match(plain, /\bX\b/);
        assert.match(plain, /\bP\b/);
      }
    }
  }
});
