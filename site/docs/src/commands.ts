/**
 * The commands, for the reference. How each one is written comes from the CLI's own help, and
 * what it does from here. The build stops when the two do not name the same commands and options.
 */
import { read } from '@site/ui/lib/repo';

export interface Option {
  flag: string;
  text: string;
}
export interface Command {
  name: string;
  usage: string[];
  text: string;
  options: Option[];
  /** A page that says more about it. */
  more?: string;
}
interface About {
  text: string;
  options?: Record<string, string>;
  more?: string;
}

const PROJECT = 'The project, from `ontrack projects`';
const TASKS = 'One task or several: `--abbr C1,P3`';
const CONFIRM = 'Send it. Without this you only see what would be sent';
const KEY = 'A name for this one change, so that it is never sent twice';
/** Said once at the top of the page. */
export const EVERYWHERE: Option[] = [
  { flag: '--json', text: 'JSON instead of a table' },
  { flag: '--output agent-json', text: 'One line of JSON for agents. Some commands then need `--project-id`, or exactly one task' },
];
const OUT_DIR = 'Where to save. The default is `downloads`';
const OUTSIDE = 'Allow a folder outside the one you are in';

/** Options that mean the same everywhere. */
const SHARED: Record<string, string> = {
  '--project-id': PROJECT,
  '--abbr': 'The short name of the task, such as `C1`',
  '--task-definition-id': 'The task by number, where the short name is not enough',
  '--confirm': CONFIRM,
  '--idempotency-key': KEY,
  '--input-json': 'The input, as one JSON object',
  '--input': '`-` to read the input from stdin',
  '--base-url': 'Another OnTrack server',
};
const files = {
  '--file': 'A file to send. Once for each, as `PATH` or `file0=PATH`',
  '--allow-external-file': 'Allow a file outside the folder you are in',
  '--trigger': '`ready_for_feedback` or `need_help`',
  '--comment': 'What to say with it',
};
const downloads = { '--abbr': TASKS, '--all-tasks': 'Every task of the project', '--out-dir': OUT_DIR, '--allow-external-dir': OUTSIDE };

const GROUPS: { title: string; commands: Record<string, About> }[] = [
  {
    title: 'App',
    commands: {
      '': { text: 'Opens the full-screen app, or a numbered menu on Windows and Alpine Linux.', more: '/docs/app/' },
      welcome: { text: 'Opens the numbered menu on any system.' },
    },
  },
  {
    title: 'Tasks',
    commands: {
      projects: { text: 'Lists your units, with the project ID other commands ask for.' },
      'project show': { text: 'Shows one project.' },
      units: { text: 'Lists units.' },
      'unit show': { text: 'Shows one unit.', options: { '--unit-id': 'The unit, from `ontrack units`' } },
      'unit tasks': {
        text: 'Lists the tasks of one unit.',
        options: { '--unit-id': 'The unit, from `ontrack units`', '--status': 'Only this status, such as `need_help`' },
      },
      tasks: { text: 'Lists your tasks.', options: { '--status': 'Only this status, such as `need_help`' }, more: '/docs/tasks/' },
      inbox: {
        text: 'Lists the tasks in your OnTrack inbox, or all your tasks where there is no inbox.',
        options: { '--unit-id': 'Only this unit', '--status': 'Only this status' },
      },
      'task show': { text: 'Shows one task or several.', options: { '--abbr': TASKS, '--all-tasks': 'Every task of the project' } },
      'task prerequisites': { text: 'Shows what a task waits for.' },
      'task set-status': {
        text: 'Changes the status of a task.',
        options: {
          '--status': '`not_started`, `working_on_it`, `need_help`, `ready_for_feedback` or `assess_in_portfolio`',
        },
        more: '/docs/tasks/#change-a-status',
      },
    },
  },
  {
    title: 'Dates',
    commands: {
      'plan show': {
        text: 'Shows when each task starts and is due, and where the dates come from.',
        options: { '--include-beyond-target': 'Also tasks above the grade you aim for' },
      },
      'plan set-dates': {
        text: 'Sets your own dates for a task, in units that allow it.',
        options: { '--start': 'The first day', '--target': 'The day you want to be done' },
        more: '/docs/tasks/#plan-your-dates',
      },
      'plan reset': { text: 'Goes back to the dates of the unit.' },
    },
  },
  {
    title: 'Feedback',
    commands: {
      'feedback list': {
        text: 'Shows the comments on one task or several.',
        options: { '--abbr': TASKS, '--all-tasks': 'Every task of the project' },
        more: '/docs/feedback/',
      },
      'feedback watch': {
        text: 'Shows new comments on one task as they arrive.',
        options: {
          '--interval': 'Seconds between two looks. The default is 15',
          '--history': 'How many earlier comments to start with. The default is 30',
        },
      },
      watch: {
        text: 'Shows new comments, statuses and due dates as they change.',
        options: { '--unit-id': 'Only this unit', '--interval': 'Seconds between two looks. The default is 60' },
      },
    },
  },
  {
    title: 'Files',
    commands: {
      'pdf task': { text: 'Downloads task sheets.', options: downloads, more: '/docs/files/' },
      'pdf submission': { text: 'Downloads the PDF of what you handed in.', options: downloads },
      'task resources': { text: 'Downloads the resources that come with a task.', options: downloads },
      'submission upload': { text: 'Hands in a task.', options: files, more: '/docs/submit/' },
      'submission upload-new-files': { text: 'Sends new files for a task you have handed in.', options: files },
      'submission status': { text: 'Shows whether OnTrack has your files, and whether their PDF is ready.' },
    },
  },
  {
    title: 'Account',
    commands: {
      login: {
        text: 'Signs in. Without options it asks how.',
        options: {
          '--auto': 'In a browser on this machine',
          '--auto-timeout-sec': 'How long to wait for the browser. The default is 300',
          '--sso': 'With your username and password in the terminal',
          '--sso-username': 'Your username, so that it does not ask',
          '--sso-timeout-sec': 'How long to wait for Monash. The default is 420',
          '--show-browser': 'Always show the browser',
          '--hide-browser': 'Never show the browser',
          '--redirect-url': 'Sign in with an address that no browser has opened yet',
          '--auth-token': 'Sign in with a token you already have',
          '--username': 'Whose token it is',
        },
        more: '/docs/sign-in/',
      },
      logout: { text: 'Signs out, and deletes the session and the browser it kept. With `--output agent-json` it needs `--confirm`.' },
      whoami: { text: 'Shows who is signed in.' },
      'auth status': { text: 'Shows how long the session lasts.' },
      'auth ensure': {
        text: 'Renews the session if it needs it.',
        options: {
          '--min-ttl-seconds': 'How long it has to last from now. The default is 60',
          '--interaction': '`if_required` to open a browser when it has to. The default is `never`',
        },
      },
      'auth-method': { text: 'Shows how this OnTrack server signs people in.' },
    },
  },
  {
    title: 'Agents',
    commands: {
      'agent list': { text: 'Lists what an agent can call, with inputs and fields.', more: '/docs/agent-calls/' },
      'agent describe': { text: 'Shows the full schema of one of them.' },
      'agent call': {
        text: 'Makes one call and prints one line of JSON.',
        options: {
          '--fields': 'Only these fields, in this order',
          '--limit': 'At most this many rows',
          '--offset': 'Skip this many rows first',
          '--compact': 'Column names once, then only values',
        },
        more: '/docs/agent-calls/#keep-it-short',
      },
      'agent stream': { text: 'Watches, and prints a line of JSON for each change.' },
      capabilities: { text: 'Lists every command that has `--output agent-json`.' },
      schema: { text: 'Shows the schema of one of those.' },
    },
  },
  {
    title: 'Diagnosis',
    commands: {
      doctor: { text: 'Tries the parts of OnTrack one by one and says which answer.', more: '/docs/troubleshooting/' },
      discover: {
        text: 'Lists the addresses the OnTrack website uses. For people who work on this tool.',
        options: {
          '--probe': 'Try those that only read',
          '--unit-id': 'The unit to try them with',
          '--task-definition-id': 'The task to try them with',
          '--limit': 'At most this many tries, up to 25. The default is 10',
        },
      },
    },
  },
];

/** The lines under "Usage:" in what `ontrack help` prints. */
export const usageLines = (source: string): string[] =>
  /^Usage:\n([\s\S]*?)\n\n/mu.exec(source)![1]!.split('\n').map((line) => line.trim());

const flagsOf = (usage: string[]) => [...new Set(usage.flatMap((line) => line.match(/--[a-z][a-z-]*/gu) ?? []))];

function reference(): { title: string; commands: Command[] }[] {
  const names = GROUPS.flatMap(({ commands }) => Object.keys(commands));
  const lines = new Map<string, string[]>(names.map((name) => [name, []]));
  for (const line of usageLines(read('src/cli.ts'))) {
    const words = /^ontrack((?: [a-z][a-z-]*)*)/u.exec(line)![1]!.trim();
    const own = lines.get(words);
    if (!own) throw new Error(`docs/src/commands.ts does not have "ontrack ${words}"`);
    own.push(line);
  }
  const all = flagsOf([...lines.values()].flat());
  const unknown = [...Object.keys(SHARED), ...EVERYWHERE.map(({ flag }) => flag.split(' ')[0]!)].find((flag) => !all.includes(flag));
  if (unknown) throw new Error(`No command has ${unknown}`);
  return GROUPS.map(({ title, commands }) => ({
    title,
    commands: Object.entries(commands).map(([name, { text, options = {}, more }]) => {
      const usage = lines.get(name)!;
      if (usage.length === 0) throw new Error(`The CLI's help does not have "ontrack ${name}"`);
      const flags = flagsOf(usage);
      const gone = Object.keys(options).find((flag) => !flags.includes(flag));
      if (gone) throw new Error(`"ontrack ${name}" has no ${gone}`);
      return {
        name: `ontrack ${name}`.trim(),
        usage,
        text,
        more,
        options: flags.filter((flag) => !['--json', '--output'].includes(flag)).map((flag) => {
          const about = options[flag] ?? SHARED[flag];
          if (!about) throw new Error(`docs/src/commands.ts does not say what ${flag} of "ontrack ${name}" does`);
          return { flag, text: about };
        }),
      };
    }),
  }));
}
export const COMMANDS = reference();
