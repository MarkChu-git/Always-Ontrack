/** Astryx's navigation, drawn when the site is built. It sends no script. */
import { SideNav, SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav';
import { Theme } from '@astryxdesign/core/theme';
import { DOCS, docsPath } from '@site/ui/lib/site';
import { ontrackTheme } from '@site/ui/theme/ontrack';
import * as stylex from '@stylexjs/stylex';

export const Side = ({ here }: { here: string }) => (
  <Theme theme={ontrackTheme} mode="dark">
    <SideNav xstyle={styles.nav}>
      {DOCS.map(({ group, pages }) => (
        <SideNavSection key={group} title={group} xstyle={styles.group}>
          {pages.map(({ slug, title }) => (
            <SideNavItem key={slug} label={title} href={docsPath(slug)} isSelected={docsPath(slug) === here} />
          ))}
        </SideNavSection>
      ))}
    </SideNav>
  </Theme>
);

const styles = stylex.create({ nav: { width: '100%' }, group: { marginBottom: '0.75rem' } });
