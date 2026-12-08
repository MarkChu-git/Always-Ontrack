/**
 * BUG-060..064 (#39): binary downloads and the planner contract, as verified
 * against doubtfire-api. See test/regressions/LEDGER.md.
 */
import { afterEach, test } from 'bun:test';
import assert from 'node:assert/strict';
import {
  contentDispositionFilename,
  InvalidPdfDownloadError,
  OnTrackApiClient,
  UnavailableDownloadError,
} from '../../src/lib/api.js';
import type { SessionData } from '../../src/lib/types.js';
import { buildTaskResourceFilename } from '../../src/lib/utils.js';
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

type Fault =
  | 'none'
  | 'wrong-start'
  | 'wrong-total'
  | 'short-body'
  | 'no-range'
  | 'http-error'
  | 'end-before-start';

/**
 * doubtfire-api's stream_file: at most `cap` bytes per response, 206 with a
 * Content-Range whenever the file is larger. `fault` corrupts one later chunk.
 */
function serveRanged(
  content: Uint8Array,
  cap: number,
  fault: Fault,
  faultAt: number,
): { requests: number } {
  const state = { requests: 0 };
  globalThis.fetch = (async (_input: URL | RequestInfo, init?: RequestInit) => {
    state.requests += 1;
    const range = new Headers(init?.headers).get('range');
    const start = range ? Number(/^bytes=(\d+)-$/.exec(range)?.[1]) : 0;
    assert.ok(Number.isInteger(start), `unexpected Range header: ${range}`);
    if (content.length <= cap && !range) {
      return new Response(content, { status: 200, headers: { 'content-type': 'application/pdf' } });
    }
    const end = Math.min(start + cap, content.length) - 1;
    const faulty = fault !== 'none' && state.requests === faultAt;
    if (faulty && fault === 'http-error') return new Response('', { status: 404 });
    const body = content.slice(start, faulty && fault === 'short-body' ? end : end + 1);
    const header =
      faulty && fault === 'wrong-start'
        ? `bytes ${start + 1}-${end}/${content.length}`
        : faulty && fault === 'wrong-total'
          ? `bytes ${start}-${end}/${content.length + 1}`
          : faulty && fault === 'end-before-start'
            ? `bytes ${start}-${start - 1}/${content.length}`
            : `bytes ${start}-${end}/${content.length}`;
    return new Response(body, {
      status: 206,
      headers: {
        'content-type': 'application/pdf',
        ...(faulty && fault === 'no-range' ? {} : { 'content-range': header }),
      },
    });
  }) as typeof fetch;
  return state;
}

test('BUG-060 a download is the whole file or an error, however the server chunks it', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        content: fc.uint8Array({ minLength: 0, maxLength: 600 }),
        cap: fc.integer({ min: 1, max: 700 }),
        fault: fc.constantFrom<Fault>(
          'none',
          'none',
          'wrong-start',
          'wrong-total',
          'short-body',
          'no-range',
          'http-error',
          'end-before-start',
        ),
        faultAt: fc.integer({ min: 2, max: 4 }),
      }),
      async ({ content, cap, fault, faultAt }) => {
        const server = serveRanged(content, cap, fault, faultAt);
        const chunks = Math.max(1, Math.ceil(content.length / cap));
        const outcome = await client()
          .downloadTaskPdfForCompatibility(session, 1, 2)
          .then(
            (download) => ({ download, error: undefined }),
            (error: unknown) => ({ download: undefined, error }),
          );
        if (fault === 'none' || faultAt > chunks) {
          assert.equal(outcome.error, undefined);
          assert.deepEqual(new Uint8Array(outcome.download!.buffer), content);
          assert.equal(server.requests, chunks);
        } else {
          // Never a silently truncated or misassembled file.
          assert.ok(outcome.error instanceof Error, `fault ${fault} produced a file`);
        }
      },
    ),
    fcConfig({
      examples: [
        // #39: a file over stream_file's cap was saved as its first chunk only.
        [
          {
            content: Uint8Array.from({ length: 25 }, (_, index) => index),
            cap: 10,
            fault: 'none',
            faultAt: 2,
          },
        ],
        [
          {
            content: Uint8Array.from({ length: 25 }, (_, index) => index),
            cap: 10,
            fault: 'short-body',
            faultAt: 3,
          },
        ],
      ],
    }),
  );
});

/** A Content-Disposition header naming `filename` the ways Rails and proxies spell it. */
const disposition = (filename: string) =>
  fc
    .record({
      type: fc.constantFrom('attachment', 'inline', 'ATTACHMENT'),
      form: fc.constantFrom('quoted', 'plain', 'star', 'both'),
      key: fc.constantFrom('filename', 'FILENAME', 'Filename'),
      spacing: fc.constantFrom('', ' '),
    })
    .map(({ type, form, key, spacing }) => {
      const quoted = `${key}${spacing}=${spacing}"${filename}"`;
      const plain = `${key}=${filename}`;
      const star = `${key}*=UTF-8''${filename}`;
      const part =
        form === 'quoted'
          ? quoted
          : form === 'plain'
            ? plain
            : form === 'star'
              ? star
              : `${quoted}; ${star}`;
      return `${type}; ${part}`;
    });

const PDF = Buffer.from('%PDF-1.7 body');
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
const TEXT = Buffer.from('plain text body');

function serveFile(body: Buffer, contentDisposition: string | undefined): { urls: string[] } {
  const seen = { urls: [] as string[] };
  globalThis.fetch = (async (input: URL | RequestInfo) => {
    seen.urls.push(String(input));
    return new Response(body, {
      status: 200,
      headers: {
        'content-type': 'application/octet-stream',
        ...(contentDisposition ? { 'content-disposition': contentDisposition } : {}),
      },
    });
  }) as typeof fetch;
  return seen;
}

const downloads = {
  taskPdf: () => client().downloadTaskPdf(session, 1, 2),
  submissionPdf: () => client().downloadSubmissionPdf(session, 1, 2),
  resources: () => client().downloadTaskResources(session, 1, 2),
};

test('BUG-061 every placeholder the server serves is unavailable, and nothing else is', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc
        .record({
          stem: fc.constantFrom(
            'FileNotFound',
            'AwaitingProcessing',
            'filenotfound',
            'AWAITINGPROCESSING',
          ),
          placeholder: fc.boolean(),
          realName: fc.stringMatching(/^[A-Za-z0-9_-]{1,12}\.pdf$/),
          endpoint: fc.constantFrom('taskPdf', 'submissionPdf', 'resources' as const),
        })
        .filter(({ realName }) => !/^(filenotfound|awaitingprocessing)\.pdf$/i.test(realName))
        .chain((input) =>
          disposition(input.placeholder ? `${input.stem}.pdf` : input.realName).map((header) => ({
            ...input,
            header,
          })),
        ),
      async ({ placeholder, endpoint, header }) => {
        // doubtfire-api never sends `filename*` on its own, and the resource
        // type check reads only `filename=` (LEDGER.md, observation OBS-1).
        fc.pre(placeholder || endpoint !== 'resources' || /filename\s*=/i.test(header));
        serveFile(PDF, header);
        const outcome = await downloads[endpoint]().then(
          () => 'saved',
          (error: unknown) => error,
        );
        if (placeholder)
          assert.ok(outcome instanceof UnavailableDownloadError, `${header} -> ${String(outcome)}`);
        else assert.equal(outcome, 'saved', header);
      },
    ),
    fcConfig({
      examples: [
        // #39: AwaitingProcessing.pdf was saved as if it were the real file.
        [
          {
            stem: 'AwaitingProcessing',
            placeholder: true,
            realName: 'a.pdf',
            endpoint: 'submissionPdf',
            header: 'attachment; filename="AwaitingProcessing.pdf"',
          },
        ],
        // #39: task_resources serves FileNotFound.pdf, never FileNotFound.zip.
        [
          {
            stem: 'FileNotFound',
            placeholder: true,
            realName: 'a.pdf',
            endpoint: 'resources',
            header: 'attachment; filename="FileNotFound.pdf"',
          },
        ],
      ],
    }),
  );
});

test('BUG-063 a task resource is validated against the type its filename declares', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        extension: fc.constantFrom(
          undefined,
          '',
          '.zip',
          '.ZIP',
          '.pdf',
          '.PDF',
          '.docx',
          '.py',
          '.txt',
        ),
        payload: fc.constantFrom('zip', 'pdf', 'text' as const),
        quoted: fc.boolean(),
      }),
      async ({ extension, payload, quoted }) => {
        const body = payload === 'zip' ? ZIP : payload === 'pdf' ? PDF : TEXT;
        const name = `resource${extension ?? ''}`;
        const seen = serveFile(
          body,
          extension === undefined
            ? undefined
            : `attachment; filename=${quoted ? `"${name}"` : name}`,
        );
        const outcome = await downloads.resources().then(
          (download) => download,
          (error: unknown) => error as Error,
        );
        const declared = (extension ?? '').toLowerCase();
        const expected =
          declared === '' || declared === '.zip' ? 'zip' : declared === '.pdf' ? 'pdf' : payload;
        if (expected === payload) {
          assert.ok(!(outcome instanceof Error), `${name}/${payload}: ${String(outcome)}`);
          assert.deepEqual(outcome.buffer, body);
        } else {
          assert.ok(outcome instanceof Error);
          assert.equal(outcome instanceof InvalidPdfDownloadError, expected === 'pdf');
        }
        // The endpoint has no as_attachment parameter.
        assert.deepEqual(seen.urls, [
          'https://ontrack.example.test/api/units/1/task_definitions/2/task_resources.json',
        ]);
      },
    ),
    fcConfig({
      examples: [
        // #39: a linked PDF resource was rejected as "not a ZIP".
        [{ extension: '.pdf', payload: 'pdf', quoted: true }],
      ],
    }),
  );
});

test('BUG-063 a resource filename keeps the served extension and never leaves its directory', () => {
  fc.assert(
    fc.property(
      fc.option(fc.string({ maxLength: 120 }), { nil: undefined }),
      fc.option(fc.string({ maxLength: 120 }), { nil: undefined }),
      fc.oneof(fc.stringMatching(/^\.[A-Za-z0-9]{1,10}$/), fc.string({ maxLength: 14 })),
      (unit, abbr, extension) => {
        const name = buildTaskResourceFilename(unit, abbr, extension);
        assert.match(
          name,
          /^[A-Za-z0-9._-]{1,80}-[A-Za-z0-9._-]{1,80}-TaskResources\.[A-Za-z0-9]{1,10}$/,
        );
        const valid = /^\.[A-Za-z0-9]{1,10}$/.test(extension);
        assert.ok(name.endsWith(`-TaskResources${valid ? extension : '.zip'}`));
      },
    ),
    fcConfig({
      examples: [
        ['FIT1045', 'P1', '.pdf'],
        ['../../etc', 'a/b', '/../x'],
      ],
    }),
  );
});

test('BUG-063 the filename token is read from quoted and plain Content-Disposition forms alike', () => {
  fc.assert(
    fc.property(
      fc.stringMatching(/^[A-Za-z0-9_-]{1,12}\.[a-z]{2,4}$/),
      fc.constantFrom('quoted', 'plain' as const),
      fc.constantFrom('attachment; ', 'inline; ', ''),
      fc.constantFrom('', '; size=12'),
      (filename, form, prefix, suffix) => {
        const header = `${prefix}filename=${form === 'quoted' ? `"${filename}"` : filename}${suffix}`;
        assert.equal(contentDispositionFilename(header), filename);
      },
    ),
    fcConfig(),
  );
});

test('BUG-062 a plan extension is sent as the integer week count Grape coerces', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: -3, max: 60 }),
      fc.integer({ min: 1, max: 99_999 }),
      fc.integer({ min: 1, max: 99_999 }),
      async (weeks, projectId, taskDefId) => {
        const bodies: Array<{ url: string; method?: string; body: unknown }> = [];
        globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
          bodies.push({
            url: String(input),
            method: init?.method,
            body: JSON.parse(String(init?.body)),
          });
          return Response.json({});
        }) as typeof fetch;
        await client().updateTaskPlan(session, projectId, taskDefId, weeks);
        assert.deepEqual(bodies, [
          {
            url: `https://ontrack.example.test/api/projects/${projectId}/task_def_id/${taskDefId}/plan`,
            method: 'PUT',
            body: { extensions: weeks },
          },
        ]);
      },
    ),
    fcConfig({ examples: [[2, 87, 13]] }),
  );
});
