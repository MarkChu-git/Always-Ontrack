/** The agent commands, from contracts/agent-commands.json. Drawn when the site is built. */
import { Table } from '@astryxdesign/core/Table';
import { Theme } from '@astryxdesign/core/theme';
import { Token } from '@astryxdesign/core/Token';
import { fields, type AgentCommand, type Field } from '@site/ui/lib/repo';
import { ontrackTheme } from '@site/ui/theme/ontrack';

import { anchor } from './nav';

const RISK: Record<string, string> = { read: 'Reads', write: 'Writes', auth: 'Session' };

export const Reference = ({ commands }: { commands: AgentCommand[] }) => (
  <Theme theme={ontrackTheme} mode="dark">
    {commands.map(({ path, description, policy, input_schema }) => {
      const input = fields(input_schema);
      return (
        <section key={path}>
          <h2 id={anchor(path)}>{path}</h2>
          <p>{description}</p>
          <div className="tokens">
            <Token label={RISK[policy.risk] ?? policy.risk} size="sm" />
            {policy.streaming && <Token label="Streams" size="sm" />}
          </div>
          {input.length > 0 ? (
            <div className="table">
              <Table<Field & Record<string, unknown>>
                data={input as (Field & Record<string, unknown>)[]}
                idKey="name"
                columns={[
                  { key: 'name', header: 'Input', renderCell: (row) => <code>{row.name}</code> },
                  { key: 'type', header: 'Type', renderCell: (row) => <code>{row.type}</code> },
                  { key: 'need', header: '' },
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
