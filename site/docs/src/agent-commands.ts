/** What each native Agent command does, in words for people, and an input to try it with. */
export const AGENT_COMMANDS: Record<string, { about: string; input: Record<string, unknown> }> = {
  'auth.status': { about: 'How long the session on this machine lasts.', input: {} },
  'projects.list': { about: 'Your units, each with the `project_id` other commands ask for.', input: {} },
  'unit.show': { about: 'One unit: its name, your grades and how many tasks it has.', input: { project_id: 87 } },
  'tutorials.status': {
    about: 'Which kinds of class the unit has, which you are enrolled in, and whether you can change.',
    input: { project_id: 87 },
  },
  'tasks.list': { about: 'The tasks of one unit.', input: { project_id: 87, status: 'need_help' } },
  'task.show': {
    about: 'One task, several or all of a unit, with more about each.',
    input: { project_id: 87, abbreviation: ['C1', 'P3'] },
  },
  'task.prerequisites': { about: 'What a task waits for.', input: { project_id: 87, abbreviation: 'C1' } },
  'feedback.list': {
    about: 'The comments on one task, without names.',
    input: { project_id: 87, abbreviation: 'D4' },
  },
  'feedback.watch': {
    about: 'New comments on one task as they arrive, without names.',
    input: { project_id: 87, abbreviation: 'D4' },
  },
  'task.resources': {
    about: 'Downloads the resources that come with a task.',
    input: { project_id: 87, abbreviation: ['D4'] },
  },
  'pdf.task': { about: 'Downloads a task sheet.', input: { project_id: 87, abbreviation: 'D4' } },
  'pdf.submission': {
    about: 'Downloads the PDF of what you handed in.',
    input: { project_id: 87, abbreviation: 'D4' },
  },
  'plan.show': { about: 'When each task starts and is due.', input: { project_id: 87 } },
  'submission.status': {
    about: 'Whether OnTrack has the files, and whether their PDF is ready.',
    input: { project_id: 87, abbreviation: 'C1' },
  },
};
