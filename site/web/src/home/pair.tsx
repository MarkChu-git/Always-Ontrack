import { pane, type } from '@site/ui/styles';
import { color, font, when } from '@site/ui/tokens.stylex';
import * as stylex from '@stylexjs/stylex';
import { useEffect, useState } from 'react';

import { Section } from './section';

const CELLS = 14 * 8;
const text = new TextEncoder();

/** The two devices of a pairing: the keys they made, and the one both can work out. */
async function pair(): Promise<CryptoKey> {
  const curve = { name: 'ECDH', namedCurve: 'P-256' };
  const [phone, terminal] = await Promise.all([
    crypto.subtle.generateKey(curve, false, ['deriveBits']),
    crypto.subtle.generateKey(curve, false, ['deriveBits']),
  ]);
  const secret = await crypto.subtle.deriveBits({ name: 'ECDH', public: terminal.publicKey }, phone.privateKey, 256);
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: text.encode('demo') },
    key,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Type on one device and read it on the other; between them is what a relay gets to see. */
export function Pair() {
  const [message, setMessage] = useState('my session');
  const [key, setKey] = useState<CryptoKey>();
  const [sealed, setSealed] = useState<Uint8Array>();
  const [opened, setOpened] = useState('my session');

  useEffect(() => {
    // Without a secure context there is no crypto, and the figure stands still.
    pair().then(setKey, () => {});
  }, []);
  useEffect(() => {
    if (!key) return;
    let isOld = false;
    void (async () => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const padded = text.encode(message.padEnd(CELLS - 16, ' ')).slice(0, CELLS - 16);
      const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, padded);
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
      if (isOld) return;
      setSealed(new Uint8Array(cipher));
      setOpened(new TextDecoder().decode(plain).trimEnd());
    })();
    return () => {
      isOld = true;
    };
  }, [key, message]);

  return (
    <Section
      title="Sign in on your phone. The middle sees noise."
      text="Pair with a browser you are already signed in to. Your session is sealed on one device and opened on the other. This figure really encrypts what you type."
    >
      <div {...stylex.props(styles.figure)}>
        <label {...stylex.props(pane.glass, styles.device)}>
          <span {...stylex.props(type.small, type.quiet)}>Your phone</span>
          <input
            value={message}
            maxLength={32}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => setMessage(event.target.value)}
            {...stylex.props(styles.text, styles.field)}
          />
          <span {...stylex.props(type.small, type.quiet)}>Type something</span>
        </label>
        <Beam />
        <div {...stylex.props(styles.relay)}>
          <div role="img" aria-label="The encrypted bytes, as a field of random brightness" {...stylex.props(styles.noise)}>
            {Array.from({ length: CELLS }, (_, index) => (
              <span
                key={index}
                {...stylex.props(styles.byte)}
                style={{ opacity: 0.06 + 0.94 * ((sealed?.[index] ?? (index * 97) % 256) / 255) ** 2.2 }}
              />
            ))}
          </div>
          <span {...stylex.props(type.small, type.quiet)}>The relay</span>
        </div>
        <Beam />
        <div {...stylex.props(pane.glass, styles.device)}>
          <span {...stylex.props(type.small, type.quiet)}>Your terminal</span>
          <output {...stylex.props(styles.text)}>{opened || '\u00a0'}</output>
          <span {...stylex.props(type.small, styles.done)}>Signed in</span>
        </div>
      </div>
    </Section>
  );
}

const Beam = () => <span aria-hidden="true" {...stylex.props(styles.beam)} />;

const run = stylex.keyframes({ from: { backgroundPosition: '180% 0' }, to: { backgroundPosition: '-80% 0' } });

const styles = stylex.create({
  figure: {
    display: 'grid',
    gridTemplateColumns: { default: '1fr 4rem auto 4rem 1fr', [when.narrow]: '1fr' },
    alignItems: 'center',
    justifyItems: 'stretch',
  },
  device: {
    display: 'grid',
    alignContent: 'space-between',
    gap: '1.5rem',
    minHeight: { default: '15.5rem', [when.narrow]: 'auto' },
    padding: '1.5rem',
    minWidth: 0,
  },
  text: {
    width: '100%',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    fontFamily: font.code,
    fontSize: '1.375rem',
    fontWeight: 500,
    letterSpacing: '-0.03em',
    whiteSpace: 'nowrap',
  },
  field: {
    paddingBlockEnd: '0.375rem',
    borderBlockEndWidth: 1,
    borderBlockEndStyle: 'solid',
    borderBlockEndColor: { default: color.edge, ':focus': color.blue },
    outline: 'none',
    caretColor: color.blue,
  },
  done: { color: color.mint },
  beam: {
    height: { default: 2, [when.narrow]: 32 },
    width: { default: 'auto', [when.narrow]: 2 },
    justifySelf: { default: 'stretch', [when.narrow]: 'center' },
    backgroundColor: 'rgb(255 255 255 / 0.1)',
    backgroundImage: `linear-gradient(90deg, transparent 35%, ${color.blue} 50%, transparent 65%)`,
    backgroundSize: '100% 100%',
    backgroundRepeat: 'no-repeat',
    animationName: { default: run, [when.calm]: 'none' },
    animationDuration: '2.6s',
    animationTimingFunction: 'linear',
    animationIterationCount: 'infinite',
  },
  relay: { display: 'grid', justifyItems: 'center', gap: '1rem' },
  noise: { display: 'grid', gridTemplateColumns: 'repeat(14, 14px)', gap: 5 },
  byte: {
    height: 14,
    borderRadius: 4,
    backgroundColor: '#a9c9ff',
    transitionProperty: 'opacity',
    transitionDuration: { default: '220ms', [when.calm]: '0ms' },
  },
});
