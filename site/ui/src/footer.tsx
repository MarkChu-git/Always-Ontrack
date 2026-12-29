import * as stylex from '@stylexjs/stylex';

import { DOCS, docsPath, REPO_URL } from './lib/site';
import { Logo } from './logo';
import { control, page, type } from './styles';
import { color, when } from './tokens.stylex';

/** The page to begin with in each part of the docs, and where to look when something is wrong. */
const ENTRIES = ['start', 'app', 'submit', 'agents', 'commands', 'troubleshooting'];
const GROUPS: [string, [string, string][]][] = [
  [
    'Docs',
    DOCS.flatMap(({ pages }) => pages)
      .filter(({ slug }) => ENTRIES.includes(slug))
      .map(({ slug, title }): [string, string] => [title, docsPath(slug)]),
  ],
  [
    'Project',
    [
      ['Changelog', '/changelog'],
      ['GitHub', REPO_URL],
      ['npm', 'https://www.npmjs.com/package/ontrack-cli'],
      ['Report a problem', `${REPO_URL}/issues`],
    ],
  ],
];

export const Footer = () => (
  <footer {...stylex.props(page.column, styles.footer)}>
    <div {...stylex.props(styles.about)}>
      <Logo width={34} height={19.75} />
      <p {...stylex.props(type.small, type.quiet, styles.note)}>
        Open source under Apache 2.0. A student project: not made by, or affiliated with, Monash
        University or Doubtfire.
      </p>
    </div>
    {GROUPS.map(([name, links]) => (
      <nav key={name} aria-label={name}>
        <p {...stylex.props(type.small, styles.name)}>{name}</p>
        <ul {...stylex.props(styles.list)}>
          {links.map(([label, href]) => (
            <li key={href}>
              <a href={href} {...stylex.props(type.small, control.link)}>
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    ))}
  </footer>
);

const styles = stylex.create({
  footer: {
    display: 'grid',
    gridTemplateColumns: { default: '1fr 10rem 10rem', [when.phone]: '1fr 1fr' },
    gap: '3rem 2rem',
    paddingBlock: '4rem 5rem',
  },
  about: { gridColumn: { default: 'auto', [when.phone]: '1 / -1' } },
  note: { maxWidth: '26rem', marginTop: '1.25rem' },
  name: { fontWeight: 580, color: color.text, marginBottom: '0.875rem' },
  list: { display: 'grid', gap: '0.625rem' },
});
