/** The upload dialog of the terminal on the page: the files, what will be sent, then what was. */
import * as stylex from '@stylexjs/stylex';
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';

import { humanizeStatus, type TaskStatus } from '../../../../src/tui/tasks';
import type { Theme } from '../../../../src/tui/theme';
import { splitTitle } from '../../../../src/tui/view-model';
import { Icon, StatusIcon } from './icons';
import { KeyCap, Panel } from './tui-menu';
import type { DemoTask } from './tui-tasks';

/** One key, taken as the terminal takes it. False leaves it to the page. */
export type Press = (key: string) => boolean;
type Step = 'files' | 'review' | 'sending' | 'uploaded';

interface UploadProps {
  task: DemoTask;
  theme: Theme;
  /** Take the keyboard. Not to raise the keyboard of a phone. */
  isFocused: boolean;
  keys: Ref<Press>;
  onUploaded(status: TaskStatus): void;
  onClose(): void;
}

export function Upload({ task, theme, isFocused, keys, onUploaded, onClose }: UploadProps) {
  const files = task.uploadRequirements;
  const [step, setStep] = useState<Step>('files');
  const [paths, setPaths] = useState(() => files.map(({ path }) => path));
  const [comment, setComment] = useState('');
  const [isChecked, setChecked] = useState(false);
  const [isReplacing] = useState(task.uploaded !== undefined);
  const [status, setStatus] = useState<TaskStatus>(
    // As src/lib/submission-upload.ts has it: work in progress goes up with a question.
    !isReplacing && ['working_on_it', 'need_help'].includes(task.statusRaw!) ? 'need_help' : 'ready_for_feedback',
  );
  const form = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isFocused) return;
    const all = form.current!.querySelectorAll<HTMLElement>(step === 'files' ? 'input' : 'button');
    (step === 'files' ? all[0] : all[all.length - 1])?.focus({ preventScroll: true });
  }, [isFocused, step]);
  useEffect(() => {
    if (step !== 'sending') return;
    const timer = setTimeout(() => {
      setStep('uploaded');
      onUploaded(status);
    }, 1100);
    return () => clearTimeout(timer);
  }, [step]);

  const problem = (at: number) => {
    if (!isChecked || paths[at] === files[at]!.path) return;
    return paths[at]!.trim() ? 'File not found' : 'This file is required';
  };
  const review = () => {
    setChecked(true);
    if (files.every(({ path }, at) => paths[at] === path)) setStep('review');
  };
  const changeStatus = () => setStatus(status === 'need_help' ? 'ready_for_feedback' : 'need_help');
  const back = () => {
    if (step === 'review') setStep('files');
    else if (step !== 'sending') onClose();
  };
  const next = { files: review, review: () => setStep('sending'), sending: () => {}, uploaded: onClose }[step];
  const move = (by: 1 | -1) => {
    const fields = [...form.current!.querySelectorAll('input')];
    fields[fields.indexOf(document.activeElement as HTMLInputElement) + by]?.focus();
  };
  useImperativeHandle(keys, () => (key) => {
    if (key === 'Escape') back();
    else if (key === 'Enter') next();
    else if (key === 'ArrowDown') move(1);
    else if (key === 'ArrowUp') move(-1);
    else if (key.toLowerCase() === 't' && step === 'review') changeStatus();
    else return false;
    return true;
  });

  return (
    <Panel label="Upload files" onClose={step === 'review' || step === 'uploaded' ? back : undefined}>
      <p {...stylex.props(styles.head)}>
        <span {...stylex.props(styles.quiet)}>
          {task.unit} {splitTitle(task.title).code}
        </span>
        <span aria-hidden="true" {...stylex.props(styles.arrow)}>
          ›
        </span>
        {step === 'uploaded' ? (
          <span role="status" {...stylex.props(styles.done)}>
            <span style={{ display: 'flex', color: theme.status.complete }}>
              <Icon name="done" />
            </span>
            Uploaded
          </span>
        ) : (
          'Upload files'
        )}
      </p>
      <div ref={form} {...stylex.props(styles.form)}>
        {step === 'files' ? (
          <div {...stylex.props(styles.body, styles.fields)}>
            {files.map(({ key, name, path, size }, at) => (
              <Field
                key={key}
                name={name}
                placeholder="File path"
                value={paths[at]!}
                size={paths[at] === path ? size : undefined}
                problem={problem(at)}
                onChange={(value) => {
                  setChecked(false);
                  setPaths(paths.with(at, value));
                }}
              />
            ))}
            <Field name="Comment" placeholder="Optional" value={comment} onChange={setComment} />
          </div>
        ) : (
          <div {...stylex.props(styles.body)}>
            {files.map(({ key, name, path, size }) => (
              <Fact key={key} name={name}>
                <span {...stylex.props(styles.grow)}>{path}</span>
                <span {...stylex.props(styles.quiet)}>{size}</span>
              </Fact>
            ))}
            {step !== 'uploaded' && (
              <button
                type="button"
                aria-label={`Status: ${humanizeStatus(status)}`}
                disabled={step === 'sending'}
                onClick={changeStatus}
                {...stylex.props(styles.choice)}
              >
                <Fact name="Status">
                  <StatusIcon status={status} color={theme.status[status]} behind={theme.raised} />
                  <span {...stylex.props(styles.grow)}>{humanizeStatus(status)}</span>
                  {step === 'review' && (
                    <span {...stylex.props(styles.hotkey)}>
                      <KeyCap>T</KeyCap>
                    </span>
                  )}
                </Fact>
              </button>
            )}
            {comment.trim() && (
              <Fact name="Comment">
                <span {...stylex.props(styles.comment)}>{comment.trim()}</span>
              </Fact>
            )}
            {isReplacing && step !== 'uploaded' && (
              <p {...stylex.props(styles.note)}>Replaces the files you uploaded before</p>
            )}
          </div>
        )}
        <div {...stylex.props(styles.foot)}>
          {step === 'sending' ? (
            <span role="status" {...stylex.props(styles.quiet)}>
              Uploading
            </span>
          ) : (
            <>
              {step !== 'uploaded' && (
                <Button label={step === 'files' ? 'Cancel' : 'Back'} hotkey="Esc" onPress={back} />
              )}
              <Button
                label={{ files: 'Continue', review: 'Upload', uploaded: 'Close' }[step]}
                hotkey="↵"
                isPrimary
                onPress={next}
              />
            </>
          )}
        </div>
      </div>
    </Panel>
  );
}

interface ButtonProps {
  label: string;
  hotkey: string;
  isPrimary?: boolean;
  onPress(): void;
}
const Button = ({ label, hotkey, isPrimary = false, onPress }: ButtonProps) => (
  <button type="button" onClick={onPress} {...stylex.props(styles.button, isPrimary && styles.primary)}>
    {label}
    <KeyCap isDark={isPrimary}>{hotkey}</KeyCap>
  </button>
);

interface FieldProps {
  name: string;
  placeholder: string;
  value: string;
  size?: string | undefined;
  problem?: string | undefined;
  onChange(value: string): void;
}
const Field = ({ name, placeholder, value, size, problem, onChange }: FieldProps) => (
  <label {...stylex.props(styles.field)}>
    {name}
    <span {...stylex.props(styles.box)}>
      <input
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={problem !== undefined}
        onChange={(event) => onChange(event.target.value)}
        {...stylex.props(styles.input)}
      />
      {size && <span {...stylex.props(styles.quiet)}>{size}</span>}
    </span>
    {problem && (
      <span role="alert" {...stylex.props(styles.problem)}>
        {problem}
      </span>
    )}
  </label>
);

const Fact = ({ name, children }: { name: string; children: ReactNode }) => (
  <span {...stylex.props(styles.fact)}>
    <span {...stylex.props(styles.quiet, styles.name)}>{name}</span>
    {children}
  </span>
);

const small = '@container (max-width: 32.5rem)';
const hover = '@media (hover: hover)';

const styles = stylex.create({
  head: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    flex: 'none',
    padding: '1.125rem 1.25rem 0.625rem',
    fontSize: '0.8125rem',
    fontWeight: 570,
  },
  quiet: { flex: 'none', fontWeight: 500, color: 'var(--t-muted)' },
  arrow: { color: 'var(--t-faint)' },
  done: { display: 'flex', alignItems: 'center', gap: '0.5rem' },
  form: { display: 'flex', flexDirection: 'column', minHeight: 0, fontSize: '0.8125rem' },
  body: { minHeight: 0, overflowY: 'auto', padding: '0.375rem 1.25rem 1.125rem', scrollbarWidth: 'none' },
  fields: { display: 'grid', gap: '0.875rem' },
  field: {
    display: 'grid',
    gap: '0.375rem',
    fontWeight: 540,
    color: { default: 'var(--t-muted)', ':focus-within': 'var(--t-fg)' },
    cursor: 'text',
  },
  box: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.625rem',
    height: '2.125rem',
    paddingInline: '0.625rem',
    borderRadius: 6,
    backgroundColor: 'var(--t-panel)',
    boxShadow: {
      default: 'inset 0 0 0 1px var(--t-edge)',
      ':focus-within': 'inset 0 0 0 1px var(--t-accent)',
    },
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: '100%',
    outline: 'none',
    userSelect: 'text',
    fontWeight: 540,
    // Below 16px, Safari on a phone zooms into a field.
    fontSize: { default: 'inherit', '@media (hover: none)': '1rem' },
    color: 'var(--t-fg)',
    caretColor: 'var(--t-accent)',
    '::placeholder': { color: 'var(--t-muted)', opacity: 1 },
  },
  problem: { fontSize: '0.78125rem', color: 'var(--t-urgent)' },
  fact: { display: 'flex', alignItems: 'center', gap: '0.625rem', paddingBlock: '0.4375rem', fontWeight: 540 },
  name: { alignSelf: 'start', width: { default: '7.875rem', [small]: '6.5rem' } },
  grow: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  hotkey: { display: { default: 'flex', [small]: 'none' } },
  comment: { minWidth: 0, overflowWrap: 'anywhere' },
  choice: {
    display: 'block',
    width: '100%',
    borderRadius: 6,
    textAlign: 'start',
    backgroundColor: { default: 'transparent', ':enabled:hover': { default: null, [hover]: 'var(--t-hover)' } },
  },
  note: { marginTop: '0.625rem', color: 'var(--t-muted)' },
  foot: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'end',
    gap: '0.5rem',
    flex: 'none',
    minHeight: '3.3125rem',
    paddingInline: '1.25rem',
    borderBlockStartWidth: 1,
    borderBlockStartStyle: 'solid',
    borderBlockStartColor: 'var(--t-border)',
  },
  button: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.4375rem',
    height: '1.75rem',
    paddingInlineStart: '0.625rem',
    paddingInlineEnd: '0.375rem',
    borderRadius: 6,
    fontWeight: 560,
    backgroundColor: { default: 'transparent', ':hover': { default: null, [hover]: 'var(--t-hover)' } },
  },
  primary: { color: 'var(--t-on-primary)', backgroundColor: 'var(--t-primary)' },
});
