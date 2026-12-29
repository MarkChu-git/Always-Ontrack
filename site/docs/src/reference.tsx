/** Both references, drawn when the site is built. */
import { Inline } from '@site/ui/code';
import { fields, returned, type AgentCommand } from '@site/ui/lib/repo';
import { Fragment } from 'react';

import { EVERYWHERE, type Command, type Option } from './commands';
import { anchor } from './nav';

const Options = ({ options }: { options: Option[] }) => (
  <dl className="options">
    {options.map(({ flag, text }) => (
      <div key={flag}>
        <dt>
          <code>{flag}</code>
        </dt>
        <dd>
          <Inline text={text} />
        </dd>
      </div>
    ))}
  </dl>
);

/** `[--a B]` and `(--a B | --c D)` stay whole, so that a long line breaks between them. */
const Usage = ({ line }: { line: string }) =>
  line
    .split(/ (?=[[(]?--|\[|\(|[A-Z]{3,}(?: |$))(?![^[]*\])(?![^(]*\))/u)
    .map((part, index) => (
      <Fragment key={index}>
        {index > 0 && ' '}
        <span className={part.startsWith('[') ? 'optional' : undefined}>{part}</span>
      </Fragment>
    ));

export const Reference = ({ groups }: { groups: { title: string; commands: Command[] }[] }) => (
  <>
    <nav className="index" aria-label="All commands">
      {groups.map(({ title, commands }) => (
        <div key={title}>
          <b>{title}</b>
          {commands.map(({ name }) => (
            <a key={name} href={`#${anchor(name)}`}>
              {name.replace(/^ontrack (?=.)/u, '')}
            </a>
          ))}
        </div>
      ))}
    </nav>
    <p className="label">Many commands take</p>
    <Options options={EVERYWHERE} />
    {groups.map(({ title, commands }) => (
      <section key={title}>
        <h2 id={anchor(title)}>{title}</h2>
        {commands.map(({ name, usage, text, options, more }) => (
          <section key={name}>
            <h3 id={anchor(name)}>{name}</h3>
            <p>
              <Inline text={text} /> {more && <a href={more}>Guide</a>}
            </p>
            {usage.some((line) => line.replace(' [--json]', '') !== name) && (
              <pre className="usage">
                {usage.map((line) => (
                  <code key={line}>
                    <Usage line={line} />
                  </code>
                ))}
              </pre>
            )}
            {options.length > 0 && <Options options={options} />}
          </section>
        ))}
      </section>
    ))}
  </>
);

export const AgentReference = ({ commands }: { commands: (AgentCommand & { about: string; example: string })[] }) => (
  <>
    {commands.map(({ path, about, example, input_schema, output_schema }) => {
      const input = fields(input_schema);
      return (
        <section key={path}>
          <h2 id={anchor(path)}>{path}</h2>
          <p>
            <Inline text={about} />
          </p>
          <pre className="usage">
            <code>
              <Usage line={example} />
            </code>
          </pre>
          {input.length > 0 && (
            <div className="table">
              <table>
                <thead>
                  <tr>
                    <th>Input</th>
                    <th>Type</th>
                    <th>Need</th>
                  </tr>
                </thead>
                <tbody>
                  {input.map(({ name, type, need }) => (
                    <tr key={name}>
                      <td>
                        <code>{name}</code>
                      </td>
                      <td>{type}</td>
                      <td>{need}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="label">Returns</p>
          <p className="fields">
            {returned(output_schema).map((name) => (
              <code key={name}>{name}</code>
            ))}
          </p>
        </section>
      );
    })}
  </>
);
