declare module 'virtual:product' {
  /** What to paste into a coding agent. */
  export const agentMessage: string;
  export const version: string;
  export const features: { title: string; text: string }[];
  export const agentCommands: number;
}
