/** A student with three units, for the terminal on the page. */
import type { TuiTask } from '../../../../src/tui/tasks';

export interface DemoTask extends TuiTask {
  uploadRequirements: { key: string; name: string; path: string; size: string }[];
  /** The day its files went up. */
  uploaded?: string;
  /** Tasks to finish first, and the status they have to reach. */
  after: [id: string, status: string][];
}
export const TODAY = 'Aug 12';
type Sample = Pick<TuiTask, 'unit' | 'title' | 'status' | 'due' | 'dueInDays'> & Partial<DemoTask>;

const task = (sample: Sample): DemoTask => ({
  id: sample.title.split(':')[0]!,
  projectId: 0,
  taskDefinitionId: 0,
  description: '',
  uploadRequirements: [],
  after: [],
  statusRaw: sample.status,
  ...sample,
});
const SOURCE: [path: string, size: string] = ['source.zip', '12.4 KB'];
const files = (...names: string[]) =>
  names.map((name, index) => {
    const [path, size] =
      name === 'Source code' ? SOURCE : [`${name.toLowerCase().replaceAll(' ', '-')}.pdf`, '47.1 KB'];
    return { key: `file${index}`, name, path, size };
  });

export const TASKS: readonly DemoTask[] = [
  task({
    unit: 'FIT2004',
    title: 'T3: Dynamic programming report',
    status: 'need_help',
    statusRaw: 'fix_and_resubmit',
    due: 'Aug 13',
    dueInDays: 1,
    description:
      'Explain the recurrence behind your solution, show that it ends, and measure it against the greedy version on the three data sets from the workshop.',
    after: [['T2', 'complete']],
    uploadRequirements: files('Report', 'Source code'),
    uploaded: 'Aug 10',
  }),
  task({
    unit: 'FIT1045',
    title: 'P2: Pair programming milestone',
    status: 'need_help',
    due: 'Aug 10',
    dueInDays: -2,
    description:
      'Build the main loop of the game with your partner. Name both partners on the first page of the report.',
    after: [['H1', 'ready_for_feedback']],
    uploadRequirements: files('Source code', 'Report'),
  }),
  task({
    unit: 'FIT2099',
    title: 'A2: Design rationale for the inventory system',
    status: 'working_on_it',
    due: 'Aug 14',
    dueInDays: 2,
    description:
      'Say why each class exists and what it is allowed to know. Two pages, with the class diagram from A1 brought up to date.',
    after: [['A1', 'ready_for_feedback']],
    uploadRequirements: files('Design rationale'),
  }),
  task({
    unit: 'FIT1045',
    title: 'H1: Code reading homework',
    status: 'working_on_it',
    due: 'Aug 16',
    dueInDays: 4,
    description: 'Trace the three modules by hand and write down what each one returns.',
    uploadRequirements: files('Answers'),
  }),
  task({
    unit: 'FIT2004',
    title: 'T4: Shortest paths',
    status: 'not_started',
    due: 'Aug 28',
    dueInDays: 16,
    description:
      'Find the fastest route through the campus graph, first with Dijkstra’s algorithm and then with a heuristic of your own.',
    after: [['T3', 'ready_for_feedback']],
    uploadRequirements: files('Report', 'Source code'),
  }),
  task({
    unit: 'FIT1045',
    title: 'C1: Data structures report',
    status: 'not_started',
    due: 'Aug 23',
    dueInDays: 11,
    description: 'Compare a list, a dictionary and a tree on the same three jobs, and say which one you would use.',
    uploadRequirements: files('Report'),
  }),
  task({
    unit: 'FIT1045',
    title: 'P3: Portfolio draft',
    status: 'not_started',
    due: 'Sep 04',
    dueInDays: 23,
    description: 'Collect the work you want to be assessed on, with a page on what it shows.',
    uploadRequirements: files('Portfolio'),
  }),
  task({
    unit: 'FIT2099',
    title: 'A3: Refactoring log',
    status: 'not_started',
    due: 'Sep 11',
    dueInDays: 30,
    description: 'Improve the inventory system in five commits and explain each one.',
    uploadRequirements: files('Log', 'Source code'),
  }),
  task({
    unit: 'FIT1045',
    title: 'P1: Algorithm design workbook',
    status: 'ready_for_feedback',
    due: 'Aug 14',
    dueInDays: 2,
    description: 'Design an algorithm for the vending machine and show the runs that test it.',
    uploadRequirements: files('Workbook'),
    uploaded: 'Aug 11',
  }),
  task({
    unit: 'FIT1045',
    title: 'D4: Concurrency report',
    status: 'ready_for_feedback',
    due: 'Aug 28',
    dueInDays: 16,
    description: 'Find the race in the bank program, fix it, and draw the order in which the locks are taken.',
    uploadRequirements: files('Report'),
    uploaded: 'Aug 12',
  }),
  task({
    unit: 'FIT2099',
    title: 'A1: Class diagram',
    status: 'assess_in_portfolio',
    statusRaw: 'discuss',
    due: 'Aug 09',
    dueInDays: -3,
    description: 'Draw the classes of the inventory system and how they depend on each other.',
    uploadRequirements: files('Diagram'),
    uploaded: 'Aug 07',
  }),
  task({
    unit: 'FIT2004',
    title: 'T2: Divide and conquer',
    status: 'complete',
    due: 'Aug 02',
    dueInDays: -10,
    description: 'Count the inversions of a list in less than quadratic time.',
    uploadRequirements: files('Report'),
    uploaded: 'Aug 01',
  }),
  task({
    unit: 'FIT1045',
    title: 'L1: Lab test',
    status: 'complete',
    due: 'Aug 05',
    dueInDays: -7,
    description: 'Held in your week 4 workshop.',
    uploadRequirements: files('Evidence file'),
  }),
];
