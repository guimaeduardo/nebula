/**
 * Resolve como invocar o pnpm sem cair no EINVAL ao executar `pnpm.cmd`
 * diretamente com CreateProcess no Windows.
 */
const isWindows = process.platform === 'win32';

function quoteCmdArgument(value) {
  if (/^[A-Za-z0-9@%+=:,./_-]+$/.test(value)) {
    return value;
  }
  return `"${value.replace(/"/g, '""')}"`;
}

function windowsCommandLine(command, args) {
  return [quoteCmdArgument(command), ...args.map(quoteCmdArgument)].join(' ');
}

function windowsShellInvocation(command, args) {
  const comspec = process.env.ComSpec?.trim() || 'cmd.exe';
  return {
    command: comspec,
    args: ['/d', '/s', '/c', windowsCommandLine(command, args)]
  };
}

export function pnpmInvocation(args) {
  const execPath = process.env.npm_execpath?.trim();
  if (execPath) {
    if (/\.(?:c?js|mjs)$/i.test(execPath)) {
      // Quando o pnpm foi iniciado por um script de lifecycle, o caminho aponta
      // para o CLI em JavaScript; executá-lo com o Node atual evita cmd.exe.
      return { command: process.execPath, args: [execPath, ...args] };
    }
    if (!isWindows || !/\.(?:cmd|bat)$/i.test(execPath)) {
      return { command: execPath, args };
    }
    return windowsShellInvocation(execPath, args);
  }

  if (isWindows) {
    return windowsShellInvocation('pnpm.cmd', args);
  }
  return { command: 'pnpm', args };
}
