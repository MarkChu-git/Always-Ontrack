/** Every page as plain Markdown, for agents and for the button that copies a page. */
import { fields, parseAgentMessage, read, returned } from '@site/ui/lib/repo';
import { docsPath, pageOf, SITE_URL } from '@site/ui/lib/site';
import { getCollection } from 'astro:content';

import { COMMANDS, EVERYWHERE, type Option } from './commands';
import { commands } from './nav';
import { shown, type ShownName } from './shown';

const code = (text: string, lang = '') => `\`\`\`${lang}\n${text}\n\`\`\``;
const list = (rows: { name: string; text: string }[]) => rows.map(({ name, text }) => `- \`${name}\`: ${text}`).join('\n');

const optionList = (options: Option[]) => list(options.map(({ flag, text }) => ({ name: flag, text })));

/** What stands for each part that is not text. The app to play with has nothing to say here. */
const PARTS: Record<string, (props: string) => string> = {
  Play: () => '',
  Session: () => '',
  AgentMessage: () => code(parseAgentMessage(read('README.md')), 'text'),
  Shown: (props) => {
    const { command, output } = shown(/name="(\w+)"/u.exec(props)![1] as ShownName);
    return `${code(command, 'bash')}\n\n${code(output, 'text')}`;
  },
  Cards: (props) =>
    [...props.matchAll(/'([\w-]+)'/gu)]
      .map(([, slug]) => pageOf(slug!))
      .map(({ title, slug, summary }) => `- [${title}](${docsPath(slug)}): ${summary}`)
      .join('\n'),
};
const plain = (mdx: string) =>
  mdx
    .replace(/^<(\w+)([^>]*?)\/>$/gmu, (_, name: string, props: string) => PARTS[name]!(props))
    .replace(/<\/?kbd>/gu, '`');

const reference: Record<string, () => string> = {
  commands: () =>
    `Many commands take:\n\n${optionList(EVERYWHERE)}\n\n` +
    COMMANDS.flatMap(({ title, commands: group }) => [
      `## ${title}`,
      ...group.flatMap(({ name, text, usage, options }) => [
        `### ${name}`,
        text,
        code(usage.join('\n'), 'text'),
        optionList(options),
      ]),
    ]).join('\n\n'),
  'agent-commands': () =>
    commands
      .flatMap(({ path, about, example, input_schema, output_schema }) => [
        `## ${path}`,
        about,
        code(example, 'bash'),
        list(fields(input_schema).map(({ name, type, need }) => ({ name, text: `${type}, ${need.toLowerCase()}` }))),
        `Returns: ${returned(output_schema).map((name) => `\`${name}\``).join(', ')}`,
      ])
      .join('\n\n'),
};

export async function markdownOf(slug: string): Promise<string> {
  const { title } = pageOf(slug);
  const body = reference[slug]?.() ?? plain((await getCollection('docs')).find(({ id }) => id === slug)!.body!);
  // A page that is read by itself needs all of an address.
  return `# ${title}\n\n${body.trim()}\n`.replace(/\]\(\//gu, `](${SITE_URL}/`).replace(/\n{3,}/gu, '\n\n');
}
