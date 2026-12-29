/** The agent commands, from contracts/agent-commands.json. Drawn when the site is built. */
import { Table } from '@astryxdesign/core/Table';
import { Theme } from '@astryxdesign/core/theme';
import { Token } from '@astryxdesign/core/Token';
import { fields, type AgentCommand, type Field } from '@site/ui/lib/repo';
import { ontrackTheme } from '@site/ui/theme/ontrack';

import { anchor } from './nav';

export const Reference = ({ commands }: { commands: AgentCommand[] }) => (
  <Theme theme={ontrackTheme} mode="dark">
    {commands.map(({ path, description, policy, input_schema }) => {
      const input = fields(input_schema);
      // Reading is what a command does unless it says otherwise.
      const labels = [
        ...(policy.risk === 'write' ? ['Writes'] : []),
        ...(policy.streaming ? ['Streams'] : []),
      ];
      return (
        <section key={path}>
          <h2 id={anchor(path)}>{path}</h2>
          <p>{description}</p>
          {labels.length > 0 && (
            <div className="tokens">
              {labels.map((label) => (
                <Token key={label} label={label} size="sm" />
              ))}
            </div>
          )}
          {input.length > 0 ? (
            <div className="table">
              <Table<Field & Record<string, unknown>>
                data={input as (Field & Record<string, unknown>)[]}
                idKey="name"
                columns={[
                  { key: 'name', header: 'Input', renderCell: (row) => <code>{row.name}</code> },
                  { key: 'type', header: 'Type', renderCell: (row) => <code>{row.type}</code> },
                  { key: 'need', header: 'Need' },
                ]}
              />
            </div>
          ) : (
            <p>Takes no input.</p>
          )}
        </section>
      );
    })}
  </Theme>
);
