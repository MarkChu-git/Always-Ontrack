/** What the docs quote from the real CLI. */
import recorded from '@site/ui/recorded.json';

const { docs, upload } = recorded;
const HAND_IN = 'ontrack submission upload --project-id 87 --abbr C1 --file ./report.pdf';
const ALL = {
  ...docs,
  preview: { command: HAND_IN, output: upload.preview },
  confirmed: { command: `${HAND_IN} --confirm`, output: upload.confirmed },
};
export type ShownName = keyof typeof ALL;

export function shown(name: ShownName): { command: string; output: string; isJson: boolean } {
  const { command, output } = ALL[name];
  // The number of a call says nothing here.
  const text = output.replace(/"request_id":"[^"]*",/u, '');
  return { command: command.replace(/ (?=--(?:input-json|fields)\b)/gu, ' \\\n  '), output: text, isJson: text.startsWith('{') };
}
