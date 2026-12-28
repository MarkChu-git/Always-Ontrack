import { Bar } from '@site/ui/bar';
import { Inline } from '@site/ui/code';
import { Footer } from '@site/ui/footer';
import { longDate } from '@site/ui/lib/releases';
import { NAME } from '@site/ui/lib/site';
import { control, page, type } from '@site/ui/styles';
import { color, when } from '@site/ui/tokens.stylex';
import * as stylex from '@stylexjs/stylex';
import { createFileRoute } from '@tanstack/react-router';

import { getReleases } from '../releases';

export const Route = createFileRoute('/changelog')({
  loader: () => getReleases(),
  head: () => ({
    meta: [
      { title: `Changelog · ${NAME}` },
      { name: 'description', content: 'What changed in every release of ontrack-cli.' },
      { property: 'og:title', content: 'What changed in Always Ontrack' },
    ],
  }),
  component: Changelog,
});

const KINDS = [
  ['new', 'New'],
  ['fixed', 'Fixed'],
] as const;

function Changelog() {
  const releases = Route.useLoaderData();
  return (
    <>
      <Bar here="changelog" />
      <main {...stylex.props(page.column, styles.main)}>
        <h1 {...stylex.props(type.display)}>Changelog</h1>
        {releases.map(({ version, date, url, lead, changes }) => (
          <article key={version} id={`v${version}`} {...stylex.props(styles.release)}>
            <header {...stylex.props(styles.header)}>
              <h2 {...stylex.props(styles.version)}>
                <a href={`#v${version}`}>{version}</a>
              </h2>
              <time dateTime={date} {...stylex.props(type.small, type.quiet)}>
                {longDate(date)}
              </time>
            </header>
            <div {...stylex.props(styles.body)}>
              {lead.map(({ heading, text }) =>
                heading ? (
                  <h3 key={text} {...stylex.props(type.head)}>
                    <Inline text={text} />
                  </h3>
                ) : (
                  <p key={text} {...stylex.props(type.body, type.quiet)}>
                    <Inline text={text} />
                  </p>
                ),
              )}
              {KINDS.map(([kind, name]) => {
                const some = changes.filter((change) => change.kind === kind);
                return (
                  some.length > 0 && (
                    <section key={kind} {...stylex.props(styles.kind)}>
                      <h3 {...stylex.props(type.small, styles.name)}>{name}</h3>
                      <ul {...stylex.props(styles.list)}>
                        {some.map(({ text, pull }) => (
                          <li key={text} {...stylex.props(type.body)}>
                            <Inline text={text} />{' '}
                            {pull && (
                              <a href={pull} {...stylex.props(type.small, control.link, styles.pull)}>
                                #{pull.split('/').at(-1)}
                              </a>
                            )}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )
                );
              })}
              {lead.length + changes.length === 0 && (
                <p {...stylex.props(type.body, type.quiet)}>
                  Upkeep only.{' '}
                  <a href={url} {...stylex.props(control.link)}>
                    Full notes on GitHub
                  </a>
                </p>
              )}
            </div>
          </article>
        ))}
      </main>
      <Footer />
    </>
  );
}

const styles = stylex.create({
  main: { paddingTop: { default: '11rem', [when.phone]: '7.5rem' } },
  release: {
    display: 'grid',
    gridTemplateColumns: { default: '14rem minmax(0, 44rem)', [when.phone]: '1fr' },
    gap: '1rem 2rem',
    paddingBlock: '3rem',
    borderBlockStartWidth: 1,
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: color.line,
    marginTop: { default: 0, ':first-of-type': '4rem' },
  },
  header: {
    alignSelf: 'start',
    position: { default: 'sticky', [when.phone]: 'static' },
    top: '6rem',
  },
  version: {
    fontSize: '1.75rem',
    fontWeight: 600,
    lineHeight: 1.2,
    letterSpacing: '-0.03em',
    fontVariantNumeric: 'tabular-nums',
  },
  body: { display: 'grid', gap: '1rem' },
  kind: { display: 'grid', gridTemplateColumns: { default: '4.5rem 1fr', [when.phone]: '1fr' }, gap: '0.375rem' },
  name: { color: color.faint, lineHeight: 1.7 },
  list: { display: 'grid', gap: '0.625rem' },
  pull: { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' },
});
