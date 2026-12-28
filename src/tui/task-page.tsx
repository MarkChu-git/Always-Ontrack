import { useEffect, useRef, type ReactNode } from 'react';
import { Box, useRect, type NodeHandle } from '@zenbu-labs/pixel/core';
import { formatDue } from './data';
import { useDeliberate } from './deliberate';
import { StatusIcon } from './icons';
import { useInput } from './keys';
import { useScreen } from './root';
import type { SubmissionRead } from './store';
import type { PrerequisiteInfo } from './task-extras';
import { humanizeStatus, type TuiTask } from './tasks';
import { Button, Label, Row, useTheme } from './ui';
import { dueColor, dueLabel, meets, splitTitle, statusLabel } from './view-model';

/** One thing the student can do with the open task, by button or by key. */
export interface TaskAction {
  readonly key: string;
  readonly label: string;
  readonly run: () => void;
}

export function TaskPage({
  task,
  tasks,
  submission,
  prerequisites,
  actions,
  onStatus,
  onOpen,
  readDetails,
  watchPdf,
}: {
  task: TuiTask;
  /** Every loaded task, to find the prerequisites in. */
  tasks: readonly TuiTask[];
  submission: SubmissionRead | undefined;
  prerequisites: readonly PrerequisiteInfo[];
  /** The first is the one a student most likely came for. */
  actions: readonly TaskAction[];
  onStatus: () => void;
  onOpen: (task: TuiTask) => void;
  readDetails: (task: TuiTask) => void;
  watchPdf: (task: TuiTask) => () => void;
}) {
  const theme = useTheme();
  const { x, y, line, width, height, cells } = useScreen();
  // The second half of a double click on the list lands here.
  const { confirm } = useDeliberate(null);
  const page = useRef<NodeHandle>(null);
  const text = useRef<NodeHandle>(null);
  const frame = useRect(page);
  const content = useRect(text);
  const scrolls = frame !== null && content !== null && content.height > frame.height + 1;
  const { name } = splitTitle(task.title);
  const wide = width >= x(860);
  const side = x(wide ? 45 : 20);
  useEffect(() => readDetails(task), [readDetails, task]);
  const rendering =
    submission !== undefined && submission !== 'unreadable' && submission.pdfState === 'processing';
  useEffect(() => (rendering ? watchPdf(task) : undefined), [rendering, task.id, watchPdf]);
  useInput('page', {
    onKey(key) {
      if (key.name === 'pagedown' || key.text === ' ') page.current?.scrollBy(height / 2);
      else if (key.name === 'pageup') page.current?.scrollBy(-height / 2);
    },
  });

  const facts = (
    <Box
      style={{
        flexDirection: 'column',
        gap: y(2),
        flexShrink: 0,
        ...(wide
          ? {
              width: x(297),
              padding: { left: x(18), right: x(12), top: y(18) },
              border: { left: [1, theme.border] as const },
            }
          : // The rows have an inset of their own, so their names line up with the title.
            { margin: { left: -x(9) } }),
      }}
    >
      <Fact name="Status" onPress={() => confirm(onStatus)}>
        <StatusIcon status={task.status} color={theme.status[task.status]} behind={theme.panel} />
        <Label size={13} weight={540} grow>
          {statusLabel(task)}
        </Label>
      </Fact>
      {task.dueInDays === null ? null : (
        <Fact name="Due">
          <Label size={13} weight={540}>
            {task.due}
          </Label>
          {dueLabel(task) === task.due ? null : (
            <Label size={13} color={dueColor(task, theme)} grow>
              {dueLabel(task)}
            </Label>
          )}
        </Fact>
      )}
      <Fact name="Unit">
        <Label size={13} weight={540} grow>
          {task.unit}
        </Label>
      </Fact>
      <Fact name="Files">
        <Label size={13} weight={540} color={submission ? theme.fg : theme.muted} grow>
          {submissionLabel(submission)}
        </Label>
      </Fact>
    </Box>
  );

  return (
    // Clipped, or it would grow with its content and leave the page nothing to scroll.
    <Box style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, overflow: 'hidden' }}>
      <Box
        style={{
          flexGrow: 1,
          flexShrink: 1,
          flexBasis: 0,
          minWidth: 0,
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        <Box
          ref={page}
          style={{
            flexShrink: 1,
            width: '100%',
            flexDirection: 'column',
            alignItems: 'center',
            overflow: 'scroll',
          }}
        >
          <Box
            ref={text}
            style={{
              width: '100%',
              maxWidth: x(860),
              flexShrink: 0,
              flexDirection: 'column',
              gap: y(18),
              padding: { left: side, right: side, top: y(height < y(420) ? 8 : 34), bottom: y(8) },
            }}
          >
            <Label size={23} weight={620} wrap>
              {name}
            </Label>
            {wide ? null : facts}
            {task.description ? (
              <Label size={14.5} color={theme.soft} wrap>
                {task.description}
              </Label>
            ) : null}
            {task.uploadRequirements.length > 0 ? (
              <Section name="Needs">
                {task.uploadRequirements.map((slot) => (
                  <Label key={slot.key} size={14} wrap>
                    {slot.name}
                  </Label>
                ))}
              </Section>
            ) : null}
            {prerequisites.length > 0 ? (
              <Section name="Do first">
                {prerequisites.map((needed) => (
                  <Prerequisite
                    key={needed.taskDefinitionId}
                    needed={needed}
                    task={tasks.find(
                      (one) =>
                        one.projectId === task.projectId &&
                        one.taskDefinitionId === needed.taskDefinitionId,
                    )}
                    onOpen={(one) => confirm(() => onOpen(one))}
                  />
                ))}
              </Section>
            ) : null}
          </Box>
        </Box>
        {/* After the text, and in sight when the text has to scroll. */}
        <Box
          style={{
            width: '100%',
            maxWidth: x(860),
            flexShrink: 0,
            flexWrap: 'wrap',
            gap: x(8),
            margin: { bottom: y(12) },
            // The line takes the row that would be empty where only text is drawn.
            padding: { left: side, right: side, top: scrolls && cells ? 0 : y(12) },
            border: { top: [1, scrolls ? theme.border : theme.panel] },
            // One row of them in a pane with no room for more. Ctrl+K has the rest.
            ...(height < y(300) ? { height: line(28), overflow: 'hidden' as const } : {}),
          }}
        >
          {actions.map((action, index) => (
            <Button
              key={action.key}
              label={action.label}
              hotkey={action.key.toUpperCase()}
              kind={index === 0 ? 'primary' : 'plain'}
              onPress={() => confirm(action.run)}
            />
          ))}
        </Box>
      </Box>
      {wide ? facts : null}
    </Box>
  );
}

function submissionLabel(submission: SubmissionRead | undefined): string {
  if (submission === undefined) return 'Checking';
  if (submission === 'unreadable') return 'Unknown';
  if (!submission.submissionObserved) return 'None yet';
  if (submission.pdfState === 'processing') return 'PDF on its way';
  return submission.submissionDate
    ? `Uploaded ${formatDue(submission.submissionDate)}`
    : 'Uploaded';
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
  const { x } = useScreen();
  return (
    <Row height={32} inset={9} onPress={onPress}>
      <Label size={13} color={theme.muted} style={{ width: x(63) }}>
        {name}
      </Label>
      {children}
    </Row>
  );
}

function Section({ name, children }: { name: string; children: ReactNode }) {
  const theme = useTheme();
  const { y } = useScreen();
  return (
    <Box style={{ flexDirection: 'column', gap: y(5) }}>
      <Label size={13} weight={540} color={theme.muted}>
        {name}
      </Label>
      {children}
    </Box>
  );
}

/** A task to finish before this one, with how far it is. A click opens it. */
function Prerequisite({
  needed,
  task,
  onOpen,
}: {
  needed: PrerequisiteInfo;
  task: TuiTask | undefined;
  onOpen: (task: TuiTask) => void;
}) {
  const theme = useTheme();
  const { x } = useScreen();
  return (
    <Box style={{ margin: { left: -x(9) }, flexDirection: 'column' }}>
      <Row height={30} inset={9} onPress={task && (() => onOpen(task))}>
        {task ? (
          <StatusIcon status={task.status} color={theme.status[task.status]} behind={theme.panel} />
        ) : null}
        <Label size={14} style={{ flexShrink: 1, ellipsis: true }}>
          {task ? splitTitle(task.title).name : `Task ${needed.taskDefinitionId}`}
        </Label>
        {needed.requiredStatus === 'unknown' ||
        (task && meets(task, needed.requiredStatus)) ? null : (
          <Label size={13} color={theme.muted} grow>
            {`Must be ${humanizeStatus(needed.requiredStatus).toLowerCase()}`}
          </Label>
        )}
      </Row>
    </Box>
  );
}
