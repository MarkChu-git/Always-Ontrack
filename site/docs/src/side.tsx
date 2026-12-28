/** Astryx's navigation, drawn when the site is built. It sends no script. */
import { SideNav, SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav';
import { Theme } from '@astryxdesign/core/theme';
import { ontrackTheme } from '@site/ui/theme/ontrack';

import * as stylex from '@stylexjs/stylex';

import type { Page } from './nav';

export const Side = ({ pages, here }: { pages: Page[]; here: string }) => (
  <Theme theme={ontrackTheme} mode="dark">
    <SideNav xstyle={styles.nav}>
      {[...new Set(pages.map(({ group }) => group))].map((group) => (
        <SideNavSection key={group} title={group}>
          {pages
            .filter((page) => page.group === group)
            .map(({ href, title }) => (
              <SideNavItem key={href} label={title} href={href} isSelected={href === here} />
            ))}
        </SideNavSection>
      ))}
    </SideNav>
  </Theme>
);

const styles = stylex.create({ nav: { width: '100%' } });
