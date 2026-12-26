/**
 * Cross-Platform Safe Clipboard Utility (SPEC-001)
 * Copia texto (ex.: caminho completo de arquivo/pasta) para a área de transferência
 * usando stdin sem shell (proteção contra command injection) e fallback OSC 52.
 */

import { spawn } from 'node:child_process';

export interface ClipboardCommand {
  readonly command: string;
  readonly args: readonly string[];
  readonly label: string;
}

export interface ClipboardResult {
  readonly ok: boolean;
  readonly method?: string;
  readonly fallback?: boolean;
  readonly hint?: string;
  readonly error?: string;
}

export type ClipboardRunner = (cmd: ClipboardCommand, text: string, timeoutMs: number) => Promise<void>;

export interface CopyClipboardOptions {
  readonly platform?: NodeJS.Platform;
  readonly env?: NodeJS.ProcessEnv;
  readonly timeoutMs?: number;
  readonly allowOsc52Fallback?: boolean;
  readonly writeOsc52?: (sequence: string) => void;
  readonly runner?: ClipboardRunner;
}

const DEFAULT_TIMEOUT_MS = 4000;

const CMD_WL_COPY: ClipboardCommand = { command: 'wl-copy', args: [], label: 'wl-copy' };
const CMD_XCLIP: ClipboardCommand = { command: 'xclip', args: ['-selection', 'clipboard'], label: 'xclip' };
const CMD_XSEL: ClipboardCommand = { command: 'xsel', args: ['--clipboard', '--input'], label: 'xsel' };
const CMD_CLIP_EXE: ClipboardCommand = { command: 'clip.exe', args: [], label: 'clip' };
const CMD_TMUX: ClipboardCommand = { command: 'tmux', args: ['load-buffer', '-w', '-'], label: 'tmux' };

function detectLinuxSession(env: NodeJS.ProcessEnv): {
  isWayland: boolean;
  isX11: boolean;
  isWsl: boolean;
  isTmux: boolean;
} {
  const sessionType = env.XDG_SESSION_TYPE?.toLowerCase();
  const isWayland = Boolean(env.WAYLAND_DISPLAY) || sessionType === 'wayland';
  const isX11 = !isWayland && (Boolean(env.DISPLAY) || sessionType === 'x11');
  const isWsl = Boolean(env.WSL_DISTRO_NAME || env.WSL_INTEROP);
  const isTmux = Boolean(env.TMUX);
  return { isWayland, isX11, isWsl, isTmux };
}

/**
 * Retorna a lista ordenada de comandos nativos de clipboard para a plataforma informada.
 * Todos consomem o conteúdo exclusivamente via stdin (sem interpolação em argumentos).
 */
export function getClipboardCommands(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env
): readonly ClipboardCommand[] {
  if (platform === 'win32') {
    return [
      {
        command: 'powershell.exe',
        args: [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          '[Console]::InputEncoding = [System.Text.Encoding]::UTF8; Set-Clipboard -Value ([Console]::In.ReadToEnd())',
        ],
        label: 'powershell-clipboard',
      },
      CMD_CLIP_EXE,
    ];
  }

  if (platform === 'darwin') {
    return [{ command: 'pbcopy', args: [], label: 'pbcopy' }];
  }

  const { isX11, isWsl, isTmux } = detectLinuxSession(env);
  const commands: ClipboardCommand[] = [];

  if (isWsl) {
    commands.push(CMD_CLIP_EXE);
  }

  if (isX11) {
    commands.push(CMD_XCLIP, CMD_XSEL, CMD_WL_COPY);
  } else {
    commands.push(CMD_WL_COPY, CMD_XCLIP, CMD_XSEL);
  }

  if (isTmux) {
    commands.push(CMD_TMUX);
  }

  return commands;
}

/**
 * Gera a sequência ANSI OSC 52 segura em Base64 para fallback em terminais remotos/SSH.
 * Quando executado dentro do tmux, encapsula com DCS passthrough para não ser descartada.
 */
export function formatOsc52Sequence(text: string, env: NodeJS.ProcessEnv = process.env): string {
  const encoded = Buffer.from(text, 'utf8').toString('base64');
  const osc = `\x1b]52;c;${encoded}\x07`;
  if (env.TMUX) {
    return `\x1bPtmux;\x1b${osc}\x1b\\`;
  }
  return osc;
}

function getOsc52Hint(platform: NodeJS.Platform, env: NodeJS.ProcessEnv): string | undefined {
  if (platform !== 'linux') return undefined;
  const { isWayland, isX11 } = detectLinuxSession(env);
  if (isWayland) return 'instale wl-clipboard para cópia nativa no Wayland';
  if (isX11) return 'instale xclip ou xsel para cópia nativa no X11';
  return 'instale xclip, xsel ou wl-clipboard para cópia nativa';
}

function runClipboardCommand(cmd: ClipboardCommand, text: string, timeoutMs: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(cmd.command, [...cmd.args], {
      stdio: ['pipe', 'ignore', 'ignore'],
      shell: false,
      windowsHide: true,
    });

    let settled = false;
    const finish = (err?: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve();
    };

    const timer = setTimeout(() => {
      child.kill();
      finish(new Error(`Timeout ao executar ${cmd.command}`));
    }, timeoutMs);

    child.once('error', (err) => finish(err));
    child.once('close', (code) => {
      if (code === 0) finish();
      else finish(new Error(`${cmd.command} encerrou com código ${code ?? 'desconhecido'}`));
    });

    child.stdin.once('error', (err) => finish(err));
    child.stdin.end(text, 'utf8');
  });
}

/**
 * Copia `text` para o clipboard do sistema operacional com degradação segura.
 */
export async function copyTextToClipboard(
  text: string,
  options: CopyClipboardOptions = {}
): Promise<ClipboardResult> {
  if (!text) {
    return { ok: false, error: 'Nenhum caminho disponível para copiar.' };
  }

  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const runner = options.runner ?? runClipboardCommand;
  const commands = getClipboardCommands(platform, env);

  let lastError = 'Nenhum utilitário de clipboard disponível';
  for (const cmd of commands) {
    try {
      await runner(cmd, text, timeoutMs);
      return { ok: true, method: cmd.label };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  const allowOsc52 = options.allowOsc52Fallback ?? Boolean(process.stdout.isTTY);
  if (allowOsc52) {
    const writer = options.writeOsc52 ?? ((seq: string) => {
      process.stdout.write(seq);
    });
    writer(formatOsc52Sequence(text, env));
    return {
      ok: true,
      method: 'osc52',
      fallback: true,
      hint: getOsc52Hint(platform, env),
    };
  }

  return { ok: false, error: lastError };
}
