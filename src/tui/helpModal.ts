/**
 * Exploreio Tabbed Help Modal (SPEC-009)
 * Modal de ajuda organizado em 5 guias navegáveis por numerais (1-5),
 * setas laterais (←/→, h/l) e Tab/Shift+Tab, respeitando os 3 temas oficiais
 * (midnight, parchment, nord) e refletindo keybinds customizados dinamicamente.
 */

import type { KeybindActionId, KeybindRegistry } from '../config/keybinds.js';
import { bg, fg, type ThemePalette } from '../themes/palette.js';
import { BOLD, DIM, RESET, fitAnsi, stripUnsafeAnsi, truncateAnsi } from './ansi.js';

export type HelpTabId = 'browser' | 'files' | 'reader' | 'vim' | 'git';

export interface HelpTabDefinition {
  readonly id: HelpTabId;
  readonly num: string;
  readonly label: string;
}

export const HELP_TABS: readonly HelpTabDefinition[] = [
  { id: 'browser', num: '1', label: 'Navegador' },
  { id: 'files', num: '2', label: 'Arquivos' },
  { id: 'reader', num: '3', label: 'Leitor' },
  { id: 'vim', num: '4', label: 'Editor Vim' },
  { id: 'git', num: '5', label: 'Git & Binds' },
];

export interface HelpModalRenderOptions {
  readonly activeTab: HelpTabId;
  readonly keybinds: KeybindRegistry;
  readonly width: number;
  readonly height: number;
  readonly theme: ThemePalette;
}

export function getNextHelpTab(current: HelpTabId, delta: number): HelpTabId {
  const idx = HELP_TABS.findIndex((t) => t.id === current);
  const safeIdx = idx >= 0 ? idx : 0;
  const nextIdx = (safeIdx + delta + HELP_TABS.length) % HELP_TABS.length;
  return HELP_TABS[nextIdx]!.id;
}

export function getHelpTabByNumber(digit: string): HelpTabId | null {
  const found = HELP_TABS.find((t) => t.num === digit);
  return found ? found.id : null;
}

export function getDefaultHelpTabForView(view: 'browser' | 'reader' | 'git'): HelpTabId {
  if (view === 'reader') return 'reader';
  if (view === 'git') return 'git';
  return 'browser';
}

interface HelpRow {
  readonly kind: 'section' | 'item' | 'note' | 'spacer';
  readonly keys?: string;
  readonly text?: string;
}

function buildTabRows(tab: HelpTabId, keybinds: KeybindRegistry): HelpRow[] {
  const k = (id: KeybindActionId): string => keybinds.formatActionKeys(id, '/');
  const kbKey = k('global.openKeybinds');

  if (tab === 'browser') {
    return [
      { kind: 'section', text: 'NAVEGAÇÃO (3 Painéis estilo Yazi)' },
      { kind: 'item', keys: `${k('browser.moveUp')} · ${k('browser.moveDown')}`, text: 'Mover seleção (roda do mouse suportada)' },
      { kind: 'item', keys: `${k('browser.pageUp')} · ${k('browser.pageDown')}`, text: 'Saltar 10 itens acima / abaixo' },
      { kind: 'item', keys: `${k('browser.goTop')} · ${k('browser.goBottom')}`, text: 'Ir ao topo / fim da pasta' },
      { kind: 'item', keys: k('browser.open'), text: 'Entrar na pasta ou ABRIR ARQUIVO NO LEITOR' },
      { kind: 'item', keys: k('browser.parentDir'), text: 'Voltar para o diretório pai' },
      { kind: 'item', keys: k('browser.filter'), text: 'Filtrar arquivos instantaneamente (fuzzy)' },
      { kind: 'item', keys: k('browser.toggleHidden'), text: 'Mostrar / ocultar arquivos iniciados por ponto' },
      { kind: 'item', keys: k('browser.refresh'), text: 'Recarregar listagem da pasta atual' },
      { kind: 'spacer' },
      { kind: 'section', text: 'VISUALIZAÇÃO, GRAFO MINDIO & GLOBAL' },
      { kind: 'item', keys: `${k('browser.openMindioGraph')} · ${k('browser.openMindioWeb')}`, text: 'Grafo Mindio (shell · navegador localhost)' },
      { kind: 'item', keys: k('browser.openEditor'), text: 'Abrir arquivo selecionado no Editor Vim' },
      { kind: 'item', keys: k('browser.openFullscreen'), text: 'Abrir arquivo em novo terminal TELA CHEIA' },
      { kind: 'item', keys: k('global.cycleTheme'), text: 'Alternar tema (Midnight · Parchment · Nord)' },
      { kind: 'item', keys: k('global.quit'), text: 'Sair do Exploreio' },
    ];
  }

  if (tab === 'files') {
    return [
      { kind: 'section', text: 'CRIAÇÃO & DUPLICAÇÃO' },
      { kind: 'item', keys: k('browser.createFile'), text: 'Novo arquivo (modal com seletor de extensões)' },
      { kind: 'item', keys: k('browser.createFolder'), text: 'Nova pasta (aceita subpastas a/b/c cross-OS)' },
      { kind: 'item', keys: k('browser.duplicateEntry'), text: 'Duplicar arquivo ou pasta na mesma pasta' },
      { kind: 'item', keys: k('browser.createEntry'), text: 'Criar rápido legado (termine com / para pasta)' },
      { kind: 'spacer' },
      { kind: 'section', text: 'COPIAR, MOVER, RENOMEAR & EXCLUIR (Estilo Yazi)' },
      { kind: 'item', keys: k('browser.toggleSelect'), text: 'Marcar / desmarcar item para operação em lote' },
      { kind: 'item', keys: k('browser.yankCopy'), text: 'Copiar item atual ou marcados para clipboard interno' },
      { kind: 'item', keys: k('browser.yankMove'), text: 'Recortar / marcar item(ns) para MOVER entre pastas' },
      { kind: 'item', keys: k('browser.paste'), text: 'Colar (copiar ou mover) na pasta atual' },
      { kind: 'item', keys: `${k('browser.clearSelection')} / Esc`, text: 'Limpar seleção de itens e clipboard interno' },
      { kind: 'item', keys: k('browser.renameEntry'), text: 'Renomear item selecionado (validação cross-OS)' },
      { kind: 'item', keys: k('browser.deleteEntry'), text: 'Excluir item ou marcados (confirmação obrigatória)' },
      { kind: 'item', keys: k('browser.copyPath'), text: 'Copiar caminho completo para área de transferência' },
    ];
  }

  if (tab === 'reader') {
    return [
      { kind: 'section', text: 'MODO LEITOR FULLSCREEN (MD · Mermaid · JSON · HTML · Código)' },
      { kind: 'item', keys: `${k('reader.moveUp')} · ${k('reader.moveDown')}`, text: 'Rolar linha acima / abaixo' },
      { kind: 'item', keys: `${k('reader.pageUp')} · ${k('reader.pageDown')}`, text: 'Rolar página acima / abaixo' },
      { kind: 'item', keys: `${k('reader.goTop')} · ${k('reader.goBottom')}`, text: 'Ir ao início / fim do documento' },
      { kind: 'item', keys: k('reader.toggleMode'), text: 'Alternar modo (Rendered↔Raw | Tree↔Pretty | Reader↔Source)' },
      { kind: 'item', keys: `${k('reader.search')} · ${k('reader.searchNext')}/${k('reader.searchPrev')}`, text: 'Buscar texto e saltar entre ocorrências' },
      { kind: 'item', keys: k('reader.openEditor'), text: 'Abrir documento no Editor Vim nativo' },
      { kind: 'item', keys: k('reader.openFullscreen'), text: 'Abrir documento em novo terminal tela cheia' },
      { kind: 'item', keys: k('reader.copyPath'), text: 'Copiar caminho do arquivo aberto' },
      { kind: 'item', keys: k('reader.back'), text: 'Voltar ao Navegador' },
      { kind: 'spacer' },
      { kind: 'section', text: 'JSON TREE INTERATIVO' },
      { kind: 'item', keys: k('reader.jsonToggleNode'), text: 'Expandir / recolher nó selecionado' },
      { kind: 'item', keys: `${k('reader.jsonExpandNode')} · ${k('reader.jsonCollapseNode')}`, text: 'Expandir nó · Recolher nó' },
      { kind: 'item', keys: `${k('reader.jsonExpandAll')} · ${k('reader.jsonCollapseAll')}`, text: 'Expandir tudo · Recolher tudo' },
    ];
  }

  if (tab === 'vim') {
    return [
      { kind: 'section', text: 'MODOS DO EDITOR VIM NATIVO' },
      { kind: 'item', keys: 'i / I / a / A', text: 'Entrar em INSERT (cursor / início / após / fim)' },
      { kind: 'item', keys: 'o / O', text: 'Abrir nova linha abaixo / acima em INSERT' },
      { kind: 'item', keys: 'v / V', text: 'Entrar em VISUAL (caractere / linha)' },
      { kind: 'item', keys: 'Esc', text: 'Voltar para modo NORMAL' },
      { kind: 'spacer' },
      { kind: 'section', text: 'EDIÇÃO & NAVEGAÇÃO (NORMAL)' },
      { kind: 'item', keys: 'h j k l · w b', text: 'Mover cursor e saltar palavras' },
      { kind: 'item', keys: '0 / $ · gg / G', text: 'Início/fim da linha · topo/fim do arquivo' },
      { kind: 'item', keys: 'dd · yy · p · x', text: 'Cortar linha · copiar linha · colar · apagar char' },
      { kind: 'item', keys: 'u · Ctrl+R', text: 'Desfazer (Undo) · Refazer (Redo)' },
      { kind: 'spacer' },
      { kind: 'section', text: 'COMANDOS (:)' },
      { kind: 'item', keys: ':w · :wq · :q!', text: 'Salvar · Salvar e sair · Sair sem salvar · :<linha>' },
    ];
  }

  return [
    { kind: 'section', text: 'PAINEL GIT & GITHUB NATIVO' },
    { kind: 'item', keys: k('browser.openGitPanel'), text: 'Abrir Painel Git / GitHub a partir do Navegador' },
    { kind: 'item', keys: `1-4 · ${k('git.nextTab')}/${k('git.prevTab')}`, text: 'Alternar abas (Status · Árvore · Branches · GitHub)' },
    { kind: 'item', keys: `${k('git.stageToggle')} · ${k('git.stageAll')} · ${k('git.unstageAll')}`, text: 'Stage/Unstage item · Stage All · Unstage All' },
    { kind: 'item', keys: k('git.commit'), text: 'Criar commit das alterações em stage' },
    { kind: 'item', keys: `${k('git.pull')} / ${k('git.push')} / ${k('git.fetch')}`, text: 'Pull · Push · Fetch' },
    { kind: 'item', keys: `${k('git.createBranch')} · ${k('git.stashPush')}/${k('git.stashPop')}`, text: 'Nova branch · Stash push / pop' },
    { kind: 'item', keys: `${k('git.quickPalette')} · ${k('git.back')}`, text: 'Paleta de ações rápidas Git · Voltar ao Navegador' },
    { kind: 'spacer' },
    { kind: 'section', text: 'CUSTOMIZAÇÃO DE KEYBINDS' },
    { kind: 'item', keys: kbKey, text: 'Abrir PAINEL INTERATIVO DE EDIÇÃO DE BINDS' },
    { kind: 'item', keys: '~/.exploreiorc.json', text: 'Configuração persistente (exploreio --init-config)' },
    { kind: 'note', text: `Dica: pressione ${kbKey} agora mesmo para editar qualquer atalho!` },
  ];
}

function buildHelpTabsBar(activeTab: HelpTabId, innerW: number, theme: ThemePalette): string {
  const parts = HELP_TABS.map((tab) => {
    const isActive = tab.id === activeTab;
    return isActive
      ? `${bg(theme.selectionBg)}${fg(theme.selectionFg)}${BOLD} ${tab.num}:${tab.label} ${RESET}${bg(theme.statusBg)}`
      : `${fg(theme.muted)} ${tab.num}:${tab.label} ${RESET}${bg(theme.statusBg)}`;
  });
  return fitAnsi(` ${parts.join(`${fg(theme.border)}·${RESET}${bg(theme.statusBg)}`)}`, innerW);
}

function formatHelpRow(row: HelpRow, innerW: number, theme: ThemePalette): string {
  if (row.kind === 'spacer') return '';
  if (row.kind === 'section') {
    return `  ${fg(theme.accentAlt)}${BOLD}${truncateAnsi(stripUnsafeAnsi(row.text ?? ''), Math.max(10, innerW - 4))}${RESET}`;
  }
  if (row.kind === 'note') {
    return `  ${fg(theme.muted)}${DIM}${truncateAnsi(stripUnsafeAnsi(row.text ?? ''), Math.max(10, innerW - 4))}${RESET}`;
  }
  const keyColW = Math.min(20, Math.max(14, Math.floor(innerW * 0.27)));
  const safeKey = truncateAnsi(stripUnsafeAnsi(row.keys ?? ''), keyColW).padEnd(keyColW);
  const descBudget = Math.max(10, innerW - keyColW - 4);
  const safeDesc = truncateAnsi(stripUnsafeAnsi(row.text ?? ''), descBudget);
  return `  ${fg(theme.accent)}${BOLD}${safeKey}${RESET}${bg(theme.statusBg)} ${fg(theme.text)}${safeDesc}${RESET}`;
}

export function renderHelpModalOverlay(opts: HelpModalRenderOptions): string[] {
  const { activeTab, keybinds, width, height, theme } = opts;
  const boxW = Math.min(84, Math.max(46, width - 4));
  const innerW = Math.max(24, boxW - 2);
  const padLeft = ' '.repeat(Math.max(0, Math.floor((width - boxW) / 2)));
  const kbKey = keybinds.formatActionKeys('global.openKeybinds', '/');
  const helpKey = keybinds.formatActionKeys('global.help', '/');

  const title = `  ◈ EXPLOREIO — ATALHOS (${kbKey} Editar Binds · Esc/${helpKey} Fechar)`;
  const tabsLine = buildHelpTabsBar(activeTab, innerW, theme);
  const divider = `${fg(theme.border)}${'─'.repeat(innerW)}${RESET}`;
  const rows = buildTabRows(activeTab, keybinds).map((r) => formatHelpRow(r, innerW, theme));
  const footer = `  ${fg(theme.muted)}${DIM}1-5 ou ←/→ / Tab Trocar guia · ${kbKey} Editar Binds · Esc/${helpKey} Fechar${RESET}`;

  // Reserva 6 linhas fixas (borda sup, título, barra abas, divisor, rodapé, borda inf)
  const maxContentRows = Math.max(4, height - 8);
  const clippedContent = rows.slice(0, maxContentRows);

  const wrap = (content: string): string =>
    `${padLeft}${fg(theme.borderActive)}│${bg(theme.statusBg)}${fg(theme.text)}${fitAnsi(content, innerW)}${RESET}${fg(theme.borderActive)}│${RESET}`;

  return [
    `${padLeft}${fg(theme.borderActive)}${BOLD}╭${'─'.repeat(innerW)}╮${RESET}`,
    `${padLeft}${fg(theme.borderActive)}${BOLD}│${bg(theme.headerBg)}${fg(theme.accent)}${fitAnsi(title, innerW)}${RESET}${fg(theme.borderActive)}${BOLD}│${RESET}`,
    wrap(tabsLine),
    `${padLeft}${fg(theme.borderActive)}├${divider}┤${RESET}`,
    ...clippedContent.map(wrap),
    wrap(''),
    wrap(footer),
    `${padLeft}${fg(theme.borderActive)}${BOLD}╰${'─'.repeat(innerW)}╯${RESET}`,
  ];
}
