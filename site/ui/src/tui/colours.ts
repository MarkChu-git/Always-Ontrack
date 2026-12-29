import { darkTheme, lightTheme, type Theme } from '../../../../src/tui/theme';

const pair = <T extends Record<string, string>>(light: T, dark: T) =>
  Object.fromEntries(Object.keys(dark).map((key) => [key, `light-dark(${light[key]}, ${dark[key]})`])) as T;

/** Both themes of the terminal app in one. The colour scheme of what they are drawn in decides. */
const { name: _light, status: lightStatus, ...light } = lightTheme;
const { name: _dark, status: darkStatus, ...dark } = darkTheme;
export const colours: Omit<Theme, 'name'> = { ...pair(light, dark), status: pair(lightStatus, darkStatus) };
