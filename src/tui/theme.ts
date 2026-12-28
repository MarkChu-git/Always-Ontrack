/** Colours of the TUI. Greys carry the interface; colour means a status or a deadline. */
export interface Theme {
  name: 'dark' | 'light';
  /** Behind everything, and the sidebar. */
  bg: string;
  /** The page that holds the content. */
  panel: string;
  /** Menus and dialogs above the page. */
  raised: string;
  border: string;
  /** Border of anything raised, and of fields. */
  edge: string;
  fg: string;
  /** Running text next to a heading. */
  soft: string;
  muted: string;
  /** Marks between texts. Too faint for anything to be read. */
  faint: string;
  /** Background of the selected and the hovered row. */
  selection: string;
  hover: string;
  /** Keyboard focus. */
  accent: string;
  /** The one filled button on a screen. */
  primary: string;
  onPrimary: string;
  /** What a dialog lays over the page. */
  shade: string;
  /** Overdue / due-soon due-date colors. */
  urgent: string;
  soon: string;
  status: {
    not_started: string;
    working_on_it: string;
    need_help: string;
    ready_for_feedback: string;
    assess_in_portfolio: string;
    complete: string;
  };
}

export const darkTheme: Theme = {
  name: 'dark',
  bg: '#08090a',
  panel: '#0f1011',
  raised: '#17181a',
  border: '#1e1f22',
  edge: '#2a2b2f',
  fg: '#f7f8f8',
  soft: '#d0d6e0',
  muted: '#8a8f98',
  faint: '#62666d',
  selection: '#212226',
  hover: '#151618',
  accent: '#7c89f9',
  primary: '#e6e7ea',
  onPrimary: '#08090a',
  shade: '#05050680',
  urgent: '#eb5757',
  soon: '#f2994a',
  status: {
    not_started: '#8a8f98',
    working_on_it: '#f0bf00',
    need_help: '#eb5757',
    ready_for_feedback: '#4cb782',
    assess_in_portfolio: '#4ea7fc',
    complete: '#7c89f9',
  },
};

export const lightTheme: Theme = {
  name: 'light',
  bg: '#f4f5f6',
  panel: '#ffffff',
  raised: '#ffffff',
  border: '#e9eaec',
  edge: '#d9dbdf',
  fg: '#1b1c1e',
  soft: '#3c4149',
  muted: '#62666d',
  faint: '#83878f',
  selection: '#e6e7ea',
  hover: '#f6f7f8',
  accent: '#5e6ad2',
  primary: '#1b1c1e',
  onPrimary: '#ffffff',
  shade: '#1b1c1e2e',
  urgent: '#b83232',
  soon: '#a04a08',
  status: {
    not_started: '#62666d',
    working_on_it: '#a16a00',
    need_help: '#c93c3c',
    ready_for_feedback: '#1f7f4c',
    assess_in_portfolio: '#1d6fc4',
    complete: '#5e6ad2',
  },
};

/** Whether a terminal background, as red, green and blue up to 255, is a light one. */
export function isLight([red, green, blue]: readonly number[]): boolean {
  return 0.299 * red! + 0.587 * green! + 0.114 * blue! > 140;
}
