import type { Ref } from 'react';
import { Box, type NodeHandle } from '@zenbu-labs/pixel/core';
import { StatusIcon } from './icons';
import { useScreen } from './root';
import type { TuiTask } from './tasks';
import { Label, Row, useReveal, useTheme } from './ui';
import { dueColor, dueLabel, splitTitle, type Group } from './view-model';

export function TaskList({
  groups,
  query,
  selected,
  width,
  showUnit,
  onSelect,
  onOpen,
}: {
  groups: readonly Group[];
  query: string;
  selected: string | undefined;
  /** Room for a row. A narrow one keeps the title and the deadline. */
  width: number;
  showUnit: boolean;
  onSelect: (task: TuiTask) => void;
  onOpen: (task: TuiTask) => void;
}) {
  const { x, y } = useScreen();
  const { list, row, hold } = useReveal(selected, query);
  const roomy = width >= x(520);
  const longest = Math.max(
    0,
    ...groups.flatMap((group) => group.tasks.map((task) => splitTitle(task.title).code.length)),
  );
  // A character of a code is about a cell wide, and none has more than twelve.
  // Where the title would get too short, the unit goes first, then the code.
  const codes = x(9 * longest);
  return (
    <Box
      ref={list}
      style={{
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: 0,
        flexDirection: 'column',
        overflow: 'scroll',
        padding: { left: x(8), right: x(8), top: y(8), bottom: y(8) },
      }}
    >
      {groups.map((group) => (
        <Box
          key={group.label}
          style={{ flexDirection: 'column', flexShrink: 0, margin: { bottom: y(10) } }}
        >
          <GroupHeader group={group} />
          {group.tasks.map((task) => (
            <TaskRow
              key={task.id}
              ref={task.id === selected ? row : undefined}
              task={task}
              selected={task.id === selected}
              roomy={roomy}
              codeWidth={width >= x(430) + codes ? codes : 0}
              showUnit={showUnit && width >= x(505) + codes}
              onHover={() => {
                hold(task.id);
                onSelect(task);
              }}
              onOpen={() => onOpen(task)}
            />
          ))}
        </Box>
      ))}
    </Box>
  );
}

function GroupHeader({ group }: { group: Group }) {
  const theme = useTheme();
  const { s, x, y, line } = useScreen();
  return (
    <Box
      style={{
        // Stays in sight while its tasks go by.
        position: 'sticky',
        inset: { top: 0 },
        zIndex: 1,
        height: line(34),
        flexShrink: 0,
        alignItems: 'center',
        gap: x(10),
        padding: { left: x(12), right: x(12) },
        margin: { bottom: y(2) },
        cornerRadius: s(6),
        background: theme.hover,
      }}
    >
      <StatusIcon status={group.status} color={theme.status[group.status]} behind={theme.hover} />
      <Label size={13} weight={570}>
        {group.label}
      </Label>
      <Label size={13} color={theme.muted}>
        {group.tasks.length}
      </Label>
    </Box>
  );
}

function TaskRow({
  task,
  selected,
  roomy,
  codeWidth,
  showUnit,
  onHover,
  onOpen,
  ref,
}: {
  task: TuiTask;
  selected: boolean;
  roomy: boolean;
  /** Nothing where there is no room, or no code. */
  codeWidth: number;
  showUnit: boolean;
  onHover: () => void;
  onOpen: () => void;
  ref?: Ref<NodeHandle>;
}) {
  const theme = useTheme();
  const { x } = useScreen();
  const { code, name } = splitTitle(task.title);
  const done = task.status === 'complete';
  return (
    <Row ref={ref} height={38} selected={selected} onHover={onHover} onPress={onOpen}>
      {codeWidth > 0 ? (
        <Box style={{ width: codeWidth, flexShrink: 0 }}>
          <Label size={13} color={theme.muted} grow>
            {code}
          </Label>
        </Box>
      ) : null}
      <StatusIcon
        status={task.status}
        color={theme.status[task.status]}
        behind={selected ? theme.selection : theme.panel}
      />
      <Label weight={540} color={done ? theme.muted : theme.fg} grow>
        {name}
      </Label>
      {showUnit ? (
        <Label size={12.5} color={theme.muted}>
          {task.unit}
        </Label>
      ) : null}
      <Box style={{ minWidth: roomy ? x(100) : 'auto', flexShrink: 0, justifyContent: 'end' }}>
        <Label size={12.5} color={dueColor(task, theme)}>
          {dueLabel(task)}
        </Label>
      </Box>
    </Row>
  );
}
