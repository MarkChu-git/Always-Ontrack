/**
 * BUG-070..074: behaviour that drifted from doubtfire-api / doubtfire-web
 * 11.1.x and was realigned. See test/regressions/LEDGER.md and
 * docs/upstream-compatibility.md.
 */
import { afterEach, test } from 'bun:test';
import assert from 'node:assert/strict';
import { InvalidJsonResponseError, OnTrackApiClient } from '../../src/lib/api.js';
import { requiresInlineSubmissionComment } from '../../src/lib/submission-upload.js';
import type { SessionData, UnitSummary } from '../../src/lib/types.js';
import { isCurrentUnit, teachingPeriodActivity } from '../../src/tui/data.js';
import { fc, fcConfig } from '../support/fc.js';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

const session: SessionData = {
  baseUrl: 'https://ontrack.example.test/api',
  username: 'student1',
  authToken: 'token-123',
  savedAt: '2026-03-11T00:00:00.000Z',
  user: { id: 1, username: 'student1', role: 'student' },
};
const client = () => new OnTrackApiClient(session.baseUrl);

function parseCookieHeader(header: string): Map<string, string> {
  return new Map(
    header.split('; ').map((pair) => {
      const cut = pair.indexOf('=');
      return [pair.slice(0, cut), pair.slice(cut + 1)] as const;
    }),
  );
}

/** RFC 6265 cookie-octet: what a Set-Cookie value, and so the stored pair, can hold. */
const cookieValue = (maxLength: number) =>
  fc.stringMatching(
    new RegExp(`^[\\x21\\x23-\\x2B\\x2D-\\x3A\\x3C-\\x5B\\x5D-\\x7E]{1,${maxLength}}$`),
  );

test('BUG-070 sign-out carries the stored refresh pair, so the server can destroy it', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.option(
        fc.record({
          // The pair is stored as the server set it (Rails percent-encodes), and replayed verbatim.
          username: cookieValue(24),
          refreshToken: cookieValue(48),
        }),
        { nil: null },
      ),
      async (pair) => {
        const seen: { method?: string; url?: string; cookie: string | null }[] = [];
        globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
          seen.push({
            method: init?.method,
            url: String(input),
            cookie: new Headers(init?.headers).get('cookie'),
          });
          return Response.json(null);
        }) as typeof fetch;

        await client().signOut(session, pair);

        assert.equal(seen.length, 1);
        assert.equal(seen[0]?.method, 'DELETE');
        assert.equal(new URL(seen[0]!.url!).pathname, '/api/auth');
        if (pair === null) {
          assert.equal(seen[0]?.cookie, null);
          return;
        }
        // authentication_api.rb reads cookies[:refresh_token] and cookies[:username].
        const cookies = parseCookieHeader(seen[0]!.cookie!);
        assert.deepEqual([...cookies.keys()].sort(), ['refresh_token', 'username']);
        assert.equal(cookies.get('refresh_token'), pair.refreshToken);
        assert.equal(cookies.get('username'), pair.username);
        assert.doesNotMatch(seen[0]!.cookie!, /[\r\n]/);
      },
    ),
    fcConfig({
      examples: [
        [{ username: 'student1', refreshToken: 'opaque%3Btoken=with%2C+separators' }],
        [null],
      ],
    }),
  );
});

const trigger = fc.constantFrom('ready_for_feedback', 'need_help', 'working_on_it', undefined);

test('BUG-071 a portfolio-only task sends its comment with the upload, except when asking for help', () => {
  fc.assert(
    fc.property(
      fc.constantFrom('assess_in_portfolio_only', 'assessInPortfolioOnly', 'neither'),
      fc.constantFrom<unknown>(true, false, null, undefined, 'true', 1),
      trigger,
      fc.dictionary(fc.stringMatching(/^[a-z_]{1,8}$/), fc.jsonValue(), { maxKeys: 4 }),
      (key, flag, chosen, noise) => {
        const definition: Record<string, unknown> = { ...noise };
        delete definition.assess_in_portfolio_only;
        if (key !== 'neither') definition[key] = flag;
        // portfolio_evidence_api.rb: `task_definition.assess_in_portfolio_only && trigger != 'need_help'`.
        const expected = key !== 'neither' && flag === true && chosen !== 'need_help';
        assert.equal(requiresInlineSubmissionComment(definition, chosen as never), expected);
      },
    ),
    fcConfig({ examples: [['assess_in_portfolio_only', true, 'ready_for_feedback', {}]] }),
  );
});

const isoDate = fc
  .date({
    min: new Date('2020-01-01T00:00:00Z'),
    max: new Date('2035-12-31T00:00:00Z'),
    noInvalidDate: true,
  })
  .map((date) => date.toISOString().slice(0, 10));
const endDate = fc.oneof(isoDate, fc.constantFrom<unknown>(undefined, null, '', 'TBA', 20260101));

test('BUG-072 a unit is current exactly when it and its teaching period are active, whatever its end date says', () => {
  fc.assert(
    fc.property(
      fc.constantFrom<boolean | undefined>(true, false, undefined),
      fc.option(fc.integer({ min: 1, max: 6 }), { nil: undefined }),
      endDate,
      isoDate,
      fc.array(fc.record({ id: fc.integer({ min: 1, max: 6 }), active: fc.boolean() }), {
        maxLength: 6,
      }),
      (active, periodId, end, today, rows) => {
        const unit = { id: 7, active, teaching_period_id: periodId, end_date: end } as UnitSummary;
        const periods = teachingPeriodActivity(rows);
        assert.ok(periods);
        const current = isCurrentUnit(unit, today, periods);

        if (active === false) {
          assert.equal(current, false);
        } else if (periodId === undefined) {
          // doubtfire-web Unit.isActive: no teaching period means the unit's own flag decides.
          assert.equal(current, true);
        } else if (periods.has(periodId)) {
          // A period stays active past end_date until marking finishes (#94).
          assert.equal(current, periods.get(periodId));
        } else {
          assert.equal(current, isCurrentUnit(unit, today));
        }
      },
    ),
    fcConfig({
      examples: [
        // The reported drift: marking still open after the end date hid the unit.
        [true, 3, '2026-06-30', '2026-07-15', [{ id: 3, active: true }]],
      ],
    }),
  );
});

test('BUG-072 without teaching-period data a unit only ever leaves the current list as days pass', () => {
  fc.assert(
    fc.property(fc.boolean(), endDate, isoDate, isoDate, (active, end, dayA, dayB) => {
      const [earlier, later] = dayA <= dayB ? [dayA, dayB] : [dayB, dayA];
      const unit = { id: 7, active, end_date: end } as UnitSummary;
      const before = isCurrentUnit(unit, earlier);
      const after = isCurrentUnit(unit, later);
      assert.ok(before || !after, `hidden on ${earlier} but back on ${later}`);
      if (!active) assert.equal(before, false);
      if (active && typeof end === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(end)) {
        assert.equal(before, end >= earlier);
      } else if (active) {
        assert.equal(before, true);
      }
    }),
    fcConfig(),
  );
});

test('BUG-072 teaching-period rows the server did not shape as expected are ignored, never fatal', () => {
  fc.assert(
    fc.property(fc.jsonValue(), (body) => {
      const periods = teachingPeriodActivity(body);
      if (!Array.isArray(body)) {
        assert.equal(periods, undefined);
        return;
      }
      assert.ok(periods);
      for (const [id, active] of periods) {
        assert.equal(typeof id, 'number');
        assert.equal(typeof active, 'boolean');
      }
    }),
    fcConfig(),
  );
});

const htmlOpening = fc
  .record({
    lead: fc.constantFrom('', ' ', '\n', '\r\n\t', '﻿'),
    tag: fc.constantFrom(
      '<!doctype html>',
      '<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01//EN">',
      '<html>',
      '<HTML lang="en">',
      '<Html\n>',
    ),
    rest: fc.string({ maxLength: 60 }),
  })
  .map(({ lead, tag, rest }) => `${lead}${tag}${rest}`);

test('BUG-073 a 200 HTML page from a proxy is an invalid-JSON error, never a payload', async () => {
  await fc.assert(
    fc.asyncProperty(
      htmlOpening,
      fc.constantFrom('text/html', 'text/html; charset=utf-8', 'text/plain', ''),
      async (page, contentType) => {
        globalThis.fetch = (async () =>
          new Response(page, {
            status: 200,
            headers: contentType ? { 'content-type': contentType } : {},
          })) as typeof fetch;
        await assert.rejects(client().getAuthMethod(), InvalidJsonResponseError);
        await assert.rejects(client().listTeachingPeriods(), InvalidJsonResponseError);
      },
    ),
    fcConfig({
      examples: [['<!DOCTYPE html><html><head><title>Request Rejected</title>', 'text/html']],
    }),
  );
});

test('BUG-074 auth/method always yields an object to read fields off, whatever JSON the server answers', async () => {
  await fc.assert(
    fc.asyncProperty(fc.jsonValue(), async (body) => {
      globalThis.fetch = (async () => Response.json(body)) as typeof fetch;
      const method = await client().getAuthMethod();
      assert.equal(typeof method, 'object');
      assert.notEqual(method, null);
      assert.equal(Array.isArray(method), false);
      const plain = typeof body === 'object' && body !== null && !Array.isArray(body);
      assert.deepEqual(method, plain ? JSON.parse(JSON.stringify(body)) : {});
    }),
    fcConfig({
      examples: [[null], [[]], ['SSO'], [{ method: 'saml', redirect_to: 'https://idp.example/' }]],
    }),
  );
});
