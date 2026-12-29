/**
 * The upload dialog: choose the files, confirm, send, see what came of it.
 *
 * An upload cannot be taken back, so it is sent once per confirmation and never
 * again without a new one. When OnTrack does not answer, the outcome is unknown
 * and the dialog says so; it offers no second try.
 */
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { Box, type NodeHandle } from '@zenbu-labs/pixel/core';
import { CircleAlert, CircleCheck, CircleQuestionMark, Square, SquareCheck } from 'lucide';
import { ArtifactSafetyError } from '../lib/artifact-safety';
import { OnTrackHttpError } from '../lib/auth';
import {
  deriveDefaultSubmissionTrigger,
  type SubmissionUploadComment,
} from '../lib/submission-upload';
import type { SubmissionTrigger } from '../lib/types';
import { redactSensitiveText } from '../lib/utils';
import { useDeliberate } from './deliberate';
import { Icon, Spinner, StatusIcon } from './icons';
import { useInput } from './keys';
import { useScreen } from './root';
import { failureOf, isUnconfirmed, type SubmitActions, type SubmitOutcome } from './submit';
import type { ExtrasResult, SubmissionStatusInfo } from './task-extras';
import { humanizeStatus, type TuiTask, type UploadSlot } from './tasks';
import { Button, Dialog, KeyCap, Label, Row, TextField, useReveal, useTheme } from './ui';
import { splitTitle } from './view-model';

/** Whether OnTrack already has files for this task. */
type Earlier = 'none' | 'some' | 'unknown';

/** What the local check said about a path. */
type Check =
  | { readonly kind: 'ok'; readonly size: number }
  | { readonly kind: 'problem'; readonly message: string; readonly outside: boolean };

/** What the student confirms. Nothing in it can change once it is on screen. */
interface Review {
  readonly key: string;
  readonly earlier: Earlier;
  readonly files: readonly {
    readonly slot: UploadSlot;
    readonly path: string;
    readonly size: number;
  }[];
}

type Uploaded = Exclude<SubmitOutcome, { kind: 'auth_required' }>;

type Stage =
  | { readonly kind: 'files' }
  | { readonly kind: 'review' | 'sending' | 'unknown'; readonly review: Review }
  | { readonly kind: 'uploaded'; readonly review: Review; readonly outcome: Uploaded }
  | { readonly kind: 'failed'; readonly message: string };

export function SubmitWizard({
  task,
  submit,
  loadStatus,
  onClose,
  onAuthRequired,
}: {
  task: TuiTask;
  submit: SubmitActions;
  loadStatus: () => Promise<ExtrasResult<SubmissionStatusInfo>>;
  /** `uploaded` is true when OnTrack has new files, or may have. */
  onClose: (uploaded: boolean) => void;
  onAuthRequired: () => void;
}) {
  const theme = useTheme();
  const { x, y, line, height } = useScreen();
  const slots: readonly UploadSlot[] =
    task.uploadRequirements.length > 0
      ? task.uploadRequirements
      : [{ key: 'file0', name: 'Evidence file' }];

  const [stage, setStage] = useState<Stage>({ kind: 'files' });
  const [paths, setPaths] = useState<readonly string[]>(() => slots.map(() => ''));
  const [comment, setComment] = useState('');
  /** The slot with the cursor; one past the last slot is the comment. */
  const [field, setField] = useState(0);
  const [anywhere, setAnywhere] = useState(false);
  const [checks, setChecks] = useState<Readonly<Record<string, Check>>>({});
  const [askForMissing, setAskForMissing] = useState(false);
  const [checking, setChecking] = useState(false);
  /** The student chose the other status than the one OnTrack would set. */
  const [otherStatus, setOtherStatus] = useState(false);
  /** What `earlier` came to, once it is there. */
  const [known, setKnown] = useState<Earlier>('unknown');

  const alive = useRef(true);
  const earlier = useRef<Promise<Earlier>>(undefined);
  /** Counts attempts to continue, so that an edit made meanwhile calls one off. */
  const attempt = useRef(0);
  const sent = useRef<string>(undefined);
  const deliberate = useDeliberate(stage.kind);
  const { list, row } = useReveal(`${stage.kind}:${field}`);

  const signIn = () => {
    alive.current = false;
    onAuthRequired();
  };

  useEffect(() => {
    alive.current = true;
    earlier.current = loadStatus().then(
      (result): Earlier => {
        if (result.kind === 'auth_required' && alive.current) signIn();
        if (result.kind !== 'ok') return 'unknown';
        return result.value.submissionObserved ? 'some' : 'none';
      },
      () => 'unknown',
    );
    void earlier.current.then((before) => {
      if (alive.current) setKnown(before);
    });
    return () => {
      alive.current = false;
    };
  }, []);

  const checkOf = (path: string): Check | undefined => checks[checkId(cleanPath(path), anywhere)];
  const inspect = async (path: string, allowExternal: boolean): Promise<Check> => {
    const check = await submit
      .inspect(path, allowExternal)
      .then(({ size }): Check => ({ kind: 'ok', size }), problemWith);
    if (alive.current) {
      setChecks((now) => ({ ...now, [checkId(path, allowExternal)]: check }));
    }
    return check;
  };

  const callOff = () => {
    deliberate.seen();
    attempt.current += 1;
    setChecking(false);
  };
  const setPath = (at: number, path: string) => {
    callOff();
    setPaths((now) => now.map((one, index) => (index === at ? path : one)));
  };
  const write = (text: string) => {
    callOff();
    setComment(text);
  };
  /** Move the cursor. The file left behind is checked while the student goes on. */
  const moveTo = (next: number) => {
    if (next === field) return;
    const path = cleanPath(paths[field] ?? '');
    if (path !== '') {
      setPaths((now) => now.map((one, index) => (index === field ? path : one)));
      if (!checkOf(path)) void inspect(path, anywhere);
    }
    setField(next);
  };
  const toggleAnywhere = () => {
    callOff();
    setAnywhere(!anywhere);
    for (const path of new Set(paths.map(cleanPath))) {
      if (path !== '') void inspect(path, !anywhere);
    }
  };

  const review = async () => {
    if (checking) return;
    const wanted = paths.map(cleanPath);
    const missing = (asksFirst(known) ? [...wanted, ''] : wanted).indexOf('');
    if (missing !== -1) {
      if (missing === field) setAskForMissing(true);
      else moveTo(missing);
      return;
    }
    const mine = ++attempt.current;
    setPaths(wanted);
    setChecking(true);
    const [before = 'unknown', results] = await Promise.all([
      earlier.current,
      Promise.all(wanted.map((path) => inspect(path, anywhere))),
    ]);
    if (!alive.current || mine !== attempt.current) return;
    setChecking(false);
    if (asksFirst(before)) return askForComment();
    const files: Review['files'][number][] = [];
    for (const [at, check] of results.entries()) {
      if (check.kind === 'problem') {
        setField(at);
        return;
      }
      files.push({ slot: slots[at]!, path: wanted[at]!, size: check.size });
    }
    setStage({ kind: 'review', review: { key: `tui:${randomUUID()}`, earlier: before, files } });
  };

  /** What the upload will ask OnTrack to set: what is shown is what is sent. */
  const statusOf = (before: Earlier): SubmissionTrigger => {
    const usual =
      (before === 'some'
        ? undefined
        : deriveDefaultSubmissionTrigger({ status: task.statusRaw ?? task.status })) ??
      'ready_for_feedback';
    if (!otherStatus) return usual;
    return usual === 'need_help' ? 'ready_for_feedback' : 'need_help';
  };
  /** OnTrack refuses files for feedback on such a task without a word on what to look at. */
  const lacksComment = (trigger: SubmissionTrigger) =>
    task.portfolioOnly === true && trigger !== 'need_help' && comment.trim() === '';
  /** A status chosen on the confirmation is asked about there, where it can be changed back. */
  const asksFirst = (before: Earlier) => !otherStatus && lacksComment(statusOf(before));
  const askForComment = () => {
    toFiles();
    setField(slots.length);
    setAskForMissing(true);
  };
  const changeStatus = () => {
    deliberate.seen();
    setOtherStatus(!otherStatus);
  };

  const send = async (review: Review) => {
    if (sent.current === review.key) return;
    if (lacksComment(statusOf(review.earlier))) return askForComment();
    sent.current = review.key;
    setStage({ kind: 'sending', review });
    try {
      const outcome = await submit.run({
        task,
        mode: review.earlier === 'some' ? 'upload-new-files' : 'upload',
        files: review.files.map(({ slot, path }) => ({ key: slot.key, path })),
        allowExternalFile: anywhere,
        trigger: statusOf(review.earlier),
        comment: comment.trim() || undefined,
        idempotencyKey: review.key,
      });
      if (!alive.current) return;
      if (outcome.kind === 'auth_required') signIn();
      else setStage({ kind: 'uploaded', review, outcome });
    } catch (error) {
      if (!alive.current) return;
      if (error instanceof OnTrackHttpError && error.authFailure !== 'other') signIn();
      else if (isUnconfirmed(error)) setStage({ kind: 'unknown', review });
      else setStage({ kind: 'failed', message: failureOf(error) });
    }
  };

  const toFiles = () => setStage({ kind: 'files' });
  const written = paths.some((path) => path !== '') || comment !== '';
  const back = () => {
    if (stage.kind === 'review') toFiles();
    // Going back twice must not also throw away what was entered.
    else if (stage.kind === 'files' && written) deliberate.confirm(() => onClose(false));
    else if (stage.kind !== 'sending') {
      onClose(stage.kind === 'uploaded' || stage.kind === 'unknown');
    }
  };
  /** A path has been refused for where it is, or the student has already allowed that. */
  const choosesFolders =
    anywhere ||
    paths.some((path) => {
      const check = checkOf(path);
      return check?.kind === 'problem' && check.outside;
    });

  useInput('dialog', {
    onKey(key) {
      if (key.name === 'escape') {
        back();
        return;
      }
      if (key.name === 'enter') {
        if (stage.kind === 'files') void review();
        else if (stage.kind === 'review') deliberate.confirm(() => void send(stage.review));
        else if (stage.kind === 'uploaded' || stage.kind === 'unknown') deliberate.confirm(back);
        return;
      }
      deliberate.seen();
      const letter = key.text.toLowerCase();
      if (stage.kind === 'review' && letter === 't') changeStatus();
      else if (stage.kind === 'failed' && letter === 'r') toFiles();
      if (stage.kind !== 'files') {
        if (key.name === 'up') list.current?.scrollBy(-y(36));
        else if (key.name === 'down') list.current?.scrollBy(y(36));
        return;
      }
      const fields = slots.length + 1;
      if (key.name === 'up') moveTo(Math.max(field - 1, 0));
      else if (key.name === 'down') moveTo(Math.min(field + 1, fields - 1));
      else if (key.name === 'tab') moveTo((field + (key.shift ? -1 : 1) + fields) % fields);
      else if (key.ctrl && key.name === 'x' && choosesFolders) toggleAnywhere();
    },
    /** Only what arrived before the field had the cursor; the field takes the rest itself. */
    onPaste(text) {
      if (stage.kind !== 'files') return;
      if (field === slots.length) write(comment + text);
      else setPath(field, paths[field]! + text);
    },
  });

  const notes =
    stage.kind === 'uploaded'
      ? receiptNotes(stage.outcome)
      : stage.kind === 'review' || stage.kind === 'sending'
        ? replacementNotes(stage.review.earlier)
        : [];
  const { code, name } = splitTitle(task.title);
  const heading = {
    files: null,
    review: null,
    sending: null,
    uploaded: { text: 'Uploaded', icon: CircleCheck, glyph: '✓', color: theme.status.complete },
    failed: { text: 'Upload failed', icon: CircleAlert, glyph: '!', color: theme.urgent },
    unknown: {
      text: 'Upload not confirmed',
      icon: CircleQuestionMark,
      glyph: '?',
      color: theme.soon,
    },
  }[stage.kind];

  return (
    <Dialog
      width={600}
      top={height < y(620) ? 18 : 108}
      onClose={
        stage.kind === 'review' || stage.kind === 'uploaded' || (stage.kind === 'files' && !written)
          ? back
          : undefined
      }
    >
      <Box
        style={{
          flexShrink: 0,
          alignItems: 'center',
          gap: x(8),
          padding: { left: x(20), right: x(20), top: y(18), bottom: y(10) },
        }}
      >
        <Label size={13} color={theme.muted} style={{ flexShrink: 1, ellipsis: true }}>
          {`${task.unit} ${code || name}`}
        </Label>
        <Label size={13} color={theme.faint}>
          ›
        </Label>
        {heading ? <Icon node={heading.icon} glyph={heading.glyph} color={heading.color} /> : null}
        <Label size={13} weight={570}>
          {heading?.text ?? 'Upload files'}
        </Label>
      </Box>

      <Box
        // A new step starts at its top.
        key={stage.kind === 'files' ? 'files' : 'outcome'}
        ref={list}
        style={{
          flexDirection: 'column',
          flexShrink: 1,
          gap: y(stage.kind === 'files' ? 14 : 2),
          overflow: 'scroll',
          padding: { left: x(20), right: x(20), top: y(6), bottom: y(18) },
        }}
      >
        {stage.kind === 'files' ? (
          <>
            {slots.map((slot, at) => {
              const path = paths[at]!;
              const check = checkOf(path);
              return (
                <Field
                  key={slot.key}
                  ref={field === at ? row : undefined}
                  name={slot.name}
                  placeholder="File path"
                  value={path}
                  focused={field === at}
                  size={check?.kind === 'ok' ? formatBytes(check.size) : undefined}
                  problem={
                    check?.kind === 'problem'
                      ? check.message
                      : askForMissing && path.trim() === ''
                        ? 'This file is required'
                        : undefined
                  }
                  onChange={(value) => setPath(at, value)}
                  onFocus={() => moveTo(at)}
                >
                  <FilePath path={path} />
                </Field>
              );
            })}
            {choosesFolders ? (
              <Row height={30} inset={0} onPress={toggleAnywhere}>
                <Icon
                  node={anywhere ? SquareCheck : Square}
                  glyph={anywhere ? '☑' : '☐'}
                  color={anywhere ? theme.accent : theme.muted}
                />
                <Label size={13} grow>
                  Allow files from other folders
                </Label>
                <KeyCap>Ctrl X</KeyCap>
              </Row>
            ) : null}
            <Field
              ref={field === slots.length ? row : undefined}
              name="Comment"
              placeholder={
                task.portfolioOnly && statusOf(known) !== 'need_help'
                  ? 'What do you want feedback on?'
                  : 'Optional'
              }
              value={comment}
              focused={field === slots.length}
              problem={
                askForMissing && lacksComment(statusOf(known))
                  ? 'This task needs a comment'
                  : undefined
              }
              onChange={write}
              onFocus={() => moveTo(slots.length)}
            >
              <Label size={13} grow>
                {comment}
              </Label>
            </Field>
          </>
        ) : stage.kind === 'failed' ? (
          <Label size={14} wrap>
            {stage.message}
          </Label>
        ) : stage.kind === 'unknown' ? (
          <Box style={{ flexDirection: 'column', gap: y(14) }}>
            <Label size={14} wrap>
              The files were sent, but OnTrack did not answer. They may have arrived. Check the task
              in OnTrack before you upload again.
            </Label>
            <Box style={{ flexDirection: 'column', gap: y(4) }}>
              <Label size={13} color={theme.muted}>
                Operation key
              </Label>
              <Label size={12.5} mono wrap>
                {stage.review.key}
              </Label>
            </Box>
          </Box>
        ) : (
          <>
            {stage.review.files.map(({ slot, path, size }) => (
              <Fact key={slot.key} name={slot.name}>
                <FilePath path={path} />
                <Label size={13} color={theme.muted}>
                  {formatBytes(size)}
                </Label>
              </Fact>
            ))}
            {stage.kind === 'uploaded' ? null : (
              <StatusChoice
                status={statusOf(stage.review.earlier)}
                onPress={stage.kind === 'review' ? changeStatus : undefined}
              />
            )}
            {comment.trim() === '' ? null : (
              <Fact name="Comment">
                <Label size={13} wrap style={{ flexGrow: 1 }}>
                  {comment.trim()}
                </Label>
              </Fact>
            )}
            {notes.length === 0 ? null : (
              <Box style={{ flexDirection: 'column', gap: y(4), margin: { top: y(10) } }}>
                {notes.map((note) => (
                  <Label
                    key={note}
                    size={13}
                    color={stage.kind === 'uploaded' ? theme.soon : theme.muted}
                    wrap
                  >
                    {note}
                  </Label>
                ))}
              </Box>
            )}
          </>
        )}
      </Box>

      <Box
        style={{
          flexShrink: 0,
          alignItems: 'center',
          justifyContent: 'end',
          gap: x(8),
          padding: { left: x(20), right: x(20), top: y(12), bottom: y(12) },
          border: { top: [1, theme.border] },
        }}
      >
        {stage.kind === 'files' ? (
          <>
            {checking ? <Spinner color={theme.muted} track={theme.edge} /> : null}
            <Button label="Cancel" hotkey="Esc" kind="quiet" onPress={back} />
            <Button label="Continue" hotkey="↵" kind="primary" onPress={() => void review()} />
          </>
        ) : stage.kind === 'review' ? (
          <>
            <Button label="Back" hotkey="Esc" kind="quiet" onPress={back} />
            <Button
              label="Upload"
              hotkey="↵"
              kind="primary"
              onPress={() => deliberate.confirm(() => void send(stage.review))}
            />
          </>
        ) : stage.kind === 'sending' ? (
          <Box
            style={{
              height: line(28),
              alignItems: 'center',
              gap: x(9),
            }}
          >
            <Spinner color={theme.muted} track={theme.edge} />
            <Label size={13} color={theme.muted}>
              Uploading
            </Label>
          </Box>
        ) : stage.kind === 'failed' ? (
          <>
            <Button label="Close" hotkey="Esc" kind="quiet" onPress={back} />
            <Button
              label="Back to files"
              hotkey="R"
              kind="primary"
              onPress={() => deliberate.confirm(toFiles)}
            />
          </>
        ) : (
          <Button
            label="Close"
            hotkey="↵"
            kind="primary"
            onPress={() => deliberate.confirm(back)}
          />
        )}
      </Box>
    </Dialog>
  );
}

function Field({
  name,
  placeholder,
  value,
  focused,
  size,
  problem,
  children,
  onChange,
  onFocus,
  ref,
}: {
  name: string;
  placeholder: string;
  value: string;
  focused: boolean;
  size?: string;
  problem?: string;
  /** The value as it reads without the cursor in it. */
  children: ReactNode;
  onChange: (value: string) => void;
  onFocus: () => void;
  ref?: Ref<NodeHandle>;
}) {
  const theme = useTheme();
  const { s, x, y, line, cells } = useScreen();
  return (
    <Box
      ref={ref}
      onClick={onFocus}
      style={{ flexDirection: 'column', flexShrink: 0, gap: y(6), pointerShape: 'text' }}
    >
      <Label size={13} weight={540} color={focused ? theme.fg : theme.muted} wrap>
        {name}
      </Label>
      <Box
        style={{
          height: line(34),
          alignItems: 'center',
          gap: x(10),
          padding: { left: x(10), right: x(10) },
          cornerRadius: s(6),
          background: cells ? (focused ? theme.edge : theme.selection) : theme.panel,
          // A border takes a whole line above and below where only text is drawn.
          ...(cells
            ? {}
            : { border: { width: 1, color: focused ? theme.accent : theme.edge } as const }),
        }}
      >
        {focused || value === '' ? (
          <TextField
            value={value}
            onChange={onChange}
            placeholder={placeholder}
            focused={focused}
          />
        ) : (
          children
        )}
        {size ? (
          <Label size={12.5} color={theme.muted}>
            {size}
          </Label>
        ) : null}
      </Box>
      {problem ? (
        <Label size={12.5} color={theme.urgent} wrap>
          {problem}
        </Label>
      ) : null}
    </Box>
  );
}

function Fact({
  name,
  children,
  onPress,
}: {
  name: string;
  children: ReactNode;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const { s, x, y } = useScreen();
  return (
    <Box
      onClick={onPress}
      style={{
        flexShrink: 0,
        alignItems: 'start',
        gap: x(10),
        padding: { top: y(6), bottom: y(6) },
        cornerRadius: s(6),
        hoverBackground: onPress ? theme.hover : undefined,
        pointerShape: onPress ? 'pointer' : 'default',
      }}
    >
      <Label size={13} color={theme.muted} style={{ width: x(126), ellipsis: true }}>
        {name}
      </Label>
      {children}
    </Box>
  );
}

/** The name is what tells files apart, so the folder is the part that gives way. */
function FilePath({ path }: { path: string }) {
  const theme = useTheme();
  const folder = Buffer.byteLength(path.slice(0, path.length - basename(path).length));
  return (
    <Label
      size={13}
      weight={540}
      grow
      spans={[{ start: 0, end: folder, color: theme.muted }]}
      style={{ ellipsis: folder > 0 ? { range: [0, folder], at: 'start' } : true }}
    >
      {path}
    </Label>
  );
}

function StatusChoice({ status, onPress }: { status: SubmissionTrigger; onPress?: () => void }) {
  const theme = useTheme();
  const { x, line } = useScreen();
  return (
    <Fact name="Status" onPress={onPress}>
      {/* The height of the text, so that the key beside it does not move the row. */}
      <Box style={{ height: line(16), flexGrow: 1, alignItems: 'center', gap: x(10) }}>
        <StatusIcon status={status} color={theme.status[status]} behind={theme.raised} />
        <Label size={13} weight={540} grow>
          {humanizeStatus(status)}
        </Label>
        {onPress ? <KeyCap>T</KeyCap> : null}
      </Box>
    </Fact>
  );
}

/** One identity for a path under one rule, so a late answer never lands on another. */
const checkId = (path: string, anywhere: boolean) => `${anywhere ? 'any' : 'here'}:${path}`;

/**
 * The path meant by what was typed, pasted or dropped. Terminals quote or escape
 * a dropped file for the shell, and file managers copy an address. Only text that
 * is wrapped or escaped from end to end is changed; anything else stays as it is.
 */
function cleanPath(text: string): string {
  const path = text.trim();
  if (path.startsWith('file://')) {
    try {
      return fileURLToPath(path);
    } catch {
      return path;
    }
  }
  // Backslashes separate folders there, and quotes cannot be part of a name.
  if (process.platform === 'win32') return /^"([^"]*)"$/u.exec(path)?.[1] ?? path;
  const quoted = /^"((?:[^"\\]|\\.)*)"$/u.exec(path);
  if (quoted) return quoted[1]!.replace(/\\(["\\$`])/gu, '$1');
  const single = /^'((?:[^']|'\\'')*)'$/u.exec(path);
  if (single) return single[1]!.replaceAll(`'\\''`, `'`);
  if (path.startsWith('~/')) return cleanPath(join(homedir(), path.slice(2)));
  return /^(?:[^\s\\]|\\.)+$/u.test(path) ? path.replace(/\\(.)/gu, '$1') : path;
}

function problemWith(error: unknown): Check {
  if (error instanceof ArtifactSafetyError) {
    const outside = error.message.includes('workspace boundary');
    const reason = error.message.replace(/^Artifact path rejected: /u, '');
    return {
      kind: 'problem',
      outside,
      message: outside
        ? 'This file is outside the folder Ontrack was started in'
        : redactSensitiveText(reason.charAt(0).toUpperCase() + reason.slice(1)),
    };
  }
  const code = error instanceof Error && 'code' in error ? error.code : undefined;
  const message =
    code === 'ENOENT' || code === 'ENOTDIR'
      ? 'File not found'
      : code === 'EACCES' || code === 'EPERM'
        ? 'You do not have permission to read this file'
        : redactSensitiveText(error instanceof Error ? error.message : String(error));
  return { kind: 'problem', outside: false, message };
}

function replacementNotes(earlier: Earlier): string[] {
  if (earlier === 'none') return [];
  return [
    earlier === 'some'
      ? 'Replaces the files you uploaded before'
      : 'Replaces any files you uploaded before',
  ];
}

/** What the student would otherwise not know: everything that did not go as asked. */
function receiptNotes(outcome: Uploaded): string[] {
  if (outcome.kind === 'replayed')
    return ['These files were already uploaded, so nothing was sent'];
  const { verification, comment } = outcome.output;
  const lost: Partial<Record<SubmissionUploadComment['status'], string>> = {
    failed: 'The comment could not be posted',
    skipped_until_submission_observed: 'The comment was not posted',
  };
  return [
    ...(verification === 'observed'
      ? []
      : ['OnTrack accepted the files but does not show them yet']),
    ...(lost[comment.status] ? [lost[comment.status]!] : []),
  ];
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
