interface TuiModule {
  readonly runTui: () => Promise<boolean>;
}

/**
 * Load the separately built TUI only when a person opens it, so no other
 * command pays for it. False where this machine or terminal cannot show it.
 */
export async function launchTui(): Promise<boolean> {
  const built = import.meta.url.endsWith('.ts') ? 'tsx' : 'js';
  const moduleUrl = new URL(`../tui/index.${built}`, import.meta.url);
  const tuiModule = (await import(moduleUrl.href)) as TuiModule;
  return tuiModule.runTui();
}
