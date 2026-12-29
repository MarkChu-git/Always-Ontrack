/**
 * Loads Pixel's drawing engine and picks how it draws in this terminal: real
 * pixels where the terminal takes kitty graphics, text cells everywhere else.
 *
 * Only the engine is used, through Pixel's `core` entry. Its main entry also
 * brings a browser, which this app never shows.
 */
import { checkTerminal, detect } from '@zenbu-labs/pixel/terminal';
import { setBinding, type NativeBinding, type NativeEngine } from '@zenbu-labs/pixel/core';

/**
 * One literal `require` per platform, so `bun compile` can put the file for
 * its own platform inside the executable.
 */
function requireNative(): NativeBinding {
  switch (`${process.platform}-${process.arch}`) {
    case 'darwin-arm64':
      return require('@zenbu-labs/pixel-native-darwin-arm64/pixel.node') as NativeBinding;
    case 'darwin-x64':
      return require('@zenbu-labs/pixel-native-darwin-x64/pixel.node') as NativeBinding;
    case 'linux-arm64':
      return require('@zenbu-labs/pixel-native-linux-arm64/pixel.node') as NativeBinding;
    case 'linux-x64':
      return require('@zenbu-labs/pixel-native-linux-x64/pixel.node') as NativeBinding;
    default:
      throw new Error(`Pixel has no engine for ${process.platform}-${process.arch}.`);
  }
}

/** The engine for this machine, or null where Pixel does not run (Windows, musl). */
export function loadBinding(): NativeBinding | null {
  try {
    return requireNative();
  } catch {
    return null;
  }
}

/**
 * Ask the terminal whether it draws pixels, then open the engine on it. Null
 * if the student pressed Ctrl+C first.
 */
export async function openEngine(binding: NativeBinding): Promise<NativeEngine | null> {
  setBinding(binding);
  const terminal = detect(process.env);
  let renderer = process.env.PIXEL_RENDERER;
  if (!renderer) {
    const check = await orCtrlC(checkTerminal(terminal));
    if (!check) return null;
    renderer = check.graphics === 'supported' ? 'kitty' : 'cells';
  }
  // The engine reads the environment the process started with, not `process.env`.
  const env = { ...process.env, PIXEL_RENDERER: renderer } as Record<string, string>;
  return new binding.PixelEngine(undefined, terminal?.wrapper, env);
}

/**
 * The answer, or null on Ctrl+C. A terminal that does not know the question
 * says nothing for three seconds, with every key going to Pixel's check.
 */
async function orCtrlC<T>(answer: Promise<T>): Promise<T | null> {
  const { stdin } = process;
  if (!stdin.isTTY) return answer;
  const pressed = Promise.withResolvers<null>();
  const listen = (bytes: Buffer) => {
    if (bytes.includes(0x03)) pressed.resolve(null);
  };
  stdin.on('data', listen);
  try {
    return await Promise.race([answer, pressed.promise]);
  } finally {
    stdin.off('data', listen);
    stdin.pause();
  }
}
