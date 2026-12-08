/**
 * BUG-055 (#48): the refresh-cookie pair is recognised however the server
 * scopes it, and never taken from a foreign domain.
 * See test/regressions/LEDGER.md.
 */
import { test } from 'bun:test';
import assert from 'node:assert/strict';
import { extractRefreshCookieMaterial } from '../../src/lib/auto-login.js';
import { fc, fcConfig } from '../support/fc.js';

const label = fc.stringMatching(/^[a-z][a-z0-9]{0,7}$/);
const hostLabels = fc.array(label, { minLength: 2, maxLength: 5 });
const value = fc.stringMatching(/^[A-Za-z0-9_-]{1,24}$/);

/** One spelling of a cookie domain: optional leading dot, any case, padding. */
const spelled = (domain: string) =>
  fc
    .record({ dot: fc.boolean(), upper: fc.boolean(), pad: fc.boolean() })
    .map(({ dot, upper, pad }) => {
      const cased = upper ? domain.toUpperCase() : domain;
      return `${pad ? ' ' : ''}${dot ? '.' : ''}${cased}${pad ? ' ' : ''}`;
    });

test('BUG-055 a refresh cookie scoped to the host or any parent domain is captured', () => {
  fc.assert(
    fc.property(
      hostLabels.chain((labels) =>
        fc.record({
          labels: fc.constant(labels),
          // Each cookie is scoped at its own suffix of the host: 0 is the host itself.
          refreshDepth: fc.nat({ max: labels.length - 1 }),
          userDepth: fc.nat({ max: labels.length - 1 }),
          hostOnly: fc.boolean(),
        }),
      ),
      value,
      value,
      fc.option(fc.integer({ min: 1, max: 4_000_000_000 }), { nil: undefined }),
      ({ labels, refreshDepth, userDepth, hostOnly }, refreshToken, username, expires) => {
        const host = labels.join('.');
        const refreshDomain = hostOnly ? undefined : labels.slice(refreshDepth).join('.');
        const userDomain = labels.slice(userDepth).join('.');
        const material = extractRefreshCookieMaterial(
          [
            { name: 'unrelated', value: 'x', domain: host },
            { name: 'refresh_token', value: refreshToken, domain: refreshDomain, expires },
            { name: 'username', value: username, domain: `.${userDomain.toUpperCase()}` },
          ],
          `https://${host}`,
        );
        assert.deepEqual(material, {
          username,
          refreshToken,
          ...(expires === undefined ? {} : { expiresAt: new Date(expires * 1000).toISOString() }),
        });
      },
    ),
    fcConfig({
      examples: [
        // #48: OnTrack scoped the pair one level above the API host.
        [
          {
            labels: ['ontrack', 'infotech', 'monash', 'edu'],
            refreshDepth: 1,
            userDepth: 1,
            hostOnly: false,
          },
          'r',
          'u',
          1_900_000_000,
        ],
      ],
    }),
  );
});

test('BUG-055 a cookie from a sibling, child or look-alike domain is never taken as the refresh pair', () => {
  fc.assert(
    fc.property(
      hostLabels,
      label,
      fc.constantFrom('sibling', 'child', 'lookalike', 'unrelated'),
      value,
      value,
      fc.boolean(),
      (labels, extra, kind, refreshToken, username, foreignIsRefresh) => {
        const host = labels.join('.');
        const foreign =
          kind === 'sibling'
            ? [`${labels[0]}x${extra}`, ...labels.slice(1)].join('.')
            : kind === 'child'
              ? `${extra}.${host}`
              : kind === 'lookalike'
                ? // A string suffix of the host that is not a label suffix: `ontrack.x.edu` vs `track.x.edu`.
                  host.slice(1)
                : `${extra}.invalid`;
        fc.pre(foreign !== host && !foreign.startsWith('.') && !host.endsWith(`.${foreign}`));
        const cookies = [
          { name: 'refresh_token', value: refreshToken, domain: foreignIsRefresh ? foreign : host },
          { name: 'username', value: username, domain: foreignIsRefresh ? host : foreign },
        ];
        assert.equal(extractRefreshCookieMaterial(cookies, `https://${host}`), null);
      },
    ),
    fcConfig(),
  );
});

test('BUG-055 every spelling of the same domain scopes the cookie the same way', () => {
  fc.assert(
    fc.property(
      hostLabels.chain((labels) =>
        fc.tuple(
          fc.constant(labels.join('.')),
          spelled(labels.join('.')),
          spelled(labels.slice(1).join('.')),
        ),
      ),
      value,
      value,
      ([host, exact, parent], refreshToken, username) => {
        const material = extractRefreshCookieMaterial(
          [
            { name: 'refresh_token', value: refreshToken, domain: exact },
            { name: 'username', value: username, domain: parent },
          ],
          `https://${host.toUpperCase()}/api`,
        );
        assert.deepEqual(material, { username, refreshToken });
      },
    ),
    fcConfig(),
  );
});
