/**
 * A terminal for the checks that start the TUI as a process. It answers what
 * the drawing engine asks, keeps the text on screen, and knows which settings
 * a program changed and did not change back.
 */

export interface TestTerminalOptions {
  readonly columns?: number;
  readonly rows?: number;
  /** Pixels in the height of one character cell. */
  readonly cell?: number;
  /** Takes kitty graphics and the kitty keyboard protocol, as Ghostty and kitty do. */
  readonly graphics?: boolean;
  /** False for a terminal that ignores every question. */
  readonly answers?: boolean;
  readonly onOutput?: (terminal: TestTerminal) => void;
}

/** Settings a program has to change back, with the state a shell expects. */
const MODES: ReadonlyMap<number, { readonly name: string; readonly initial: boolean }> = new Map([
  [25, { name: 'hidden cursor', initial: true }],
  [1000, { name: 'mouse clicks', initial: false }],
  [1002, { name: 'mouse drags', initial: false }],
  [1003, { name: 'mouse movement', initial: false }],
  [1004, { name: 'focus events', initial: false }],
  [1006, { name: 'mouse reports in cells', initial: false }],
  [1016, { name: 'mouse reports in pixels', initial: false }],
  [1049, { name: 'alternate screen', initial: false }],
  [2004, { name: 'bracketed paste', initial: false }],
  [2048, { name: 'resize events', initial: false }],
]);

/** One escape sequence, or the text before the next one. */
const TOKEN =
  /\u001B\[(?<mark>[<=>?]?)(?<params>[\d:;]*)(?<middle>[ -/]*)(?<final>[@-~])|\u001B(?<kind>[\]PX^_])(?<body>[^\u0007\u001B]*)(?:\u0007|\u001B\\)|\u001B[ -/]*[0-9:;<=>?@A-OQ-WYZ\\`a-z{|}~]|(?<text>[^\u001B]+)/uy;

/** ECHO, ICANON and ISIG: a program that takes single keys turns these off. */
const LINE_INPUT = process.platform === 'darwin' ? 0x188 : 0xb;

export class TestTerminal {
  readonly pty: Bun.Terminal;
  /** Everything the program has written. */
  output = '';
  /** How many pictures the program has drawn. */
  pictures = 0;
  readonly #options: TestTerminalOptions;
  readonly #decoder = new TextDecoder();
  readonly #modes = new Map<number, boolean>();
  readonly #lineInput: number;
  #keyboard = 0;
  #modifyKeys = false;
  #pending = '';
  #columns: number;
  #rows: number;
  #screen: string[][] = [];
  #x = 0;
  #y = 0;

  constructor(options: TestTerminalOptions = {}) {
    this.#options = options;
    this.#columns = options.columns ?? 100;
    this.#rows = options.rows ?? 32;
    this.#erase(0);
    this.pty = new Bun.Terminal({
      cols: this.#columns,
      rows: this.#rows,
      data: (_, bytes) => {
        const text = this.#decoder.decode(bytes, { stream: true });
        this.output += text;
        this.#read(text);
        options.onOutput?.(this);
      },
    });
    this.#lineInput = this.pty.localFlags & LINE_INPUT;
  }

  /** What is on screen, one line per row. */
  text(): string {
    return this.#screen.map((row) => row.join('').trimEnd()).join('\n');
  }

  /** Where some text on screen starts, in columns and rows from zero. */
  find(text: string): { readonly x: number; readonly y: number } | undefined {
    for (const [y, row] of this.#screen.entries()) {
      const x = row.join('').indexOf(text);
      if (x >= 0) return { x, y };
    }
    return undefined;
  }

  /** Settings that a program changed and has not changed back. */
  leftovers(): string[] {
    const left = [...this.#modes].flatMap(([mode, on]) => {
      const known = MODES.get(mode);
      return known && known.initial !== on ? [known.name] : [];
    });
    if (this.#keyboard > 0) left.push('kitty keyboard');
    if (this.#modifyKeys) left.push('modified keys');
    if ((this.pty.localFlags & LINE_INPUT) !== this.#lineInput) left.push('raw input');
    return left;
  }

  write(input: string): void {
    this.pty.write(input);
  }

  click(text: string): void {
    const at = this.find(text);
    if (!at) throw new Error(`"${text}" is not on screen:\n${this.text()}`);
    const place = `0;${at.x + 1};${at.y + 1}`;
    this.write(`\u001B[<${place}M\u001B[<${place}m`);
  }

  resize(columns: number, rows: number): void {
    this.#columns = columns;
    this.#rows = rows;
    this.#x = Math.min(this.#x, columns - 1);
    this.#y = Math.min(this.#y, rows - 1);
    this.#erase(0);
    this.pty.resize(columns, rows);
  }

  /** Wait until a condition holds; `what` names it when it never does. */
  async until(holds: () => boolean, what: string, timeoutMs = 10_000): Promise<void> {
    const end = performance.now() + timeoutMs;
    while (!holds()) {
      if (performance.now() > end) {
        throw new Error(`Waited for ${what}. On screen:\n${this.text().trim()}`);
      }
      await Bun.sleep(5);
    }
  }

  async see(text: string, timeoutMs?: number): Promise<void> {
    await this.until(() => this.find(text) !== undefined, `"${text}"`, timeoutMs);
  }

  /** Wait until the program has written nothing for a moment. */
  async quiet(): Promise<void> {
    for (let seen = -1; seen !== this.output.length;) {
      seen = this.output.length;
      await Bun.sleep(80);
    }
  }

  close(): void {
    if (!this.pty.closed) this.pty.close();
  }

  #read(text: string): void {
    this.#pending += text;
    let end = 0;
    TOKEN.lastIndex = 0;
    for (let token = TOKEN.exec(this.#pending); token; token = TOKEN.exec(this.#pending)) {
      end = TOKEN.lastIndex;
      const { mark, params, final, middle, kind, body, text: printed } = token.groups!;
      if (printed !== undefined) this.#print(printed);
      else if (final !== undefined) this.#control(mark!, params!, `${middle}${final}`);
      else if (kind !== undefined) this.#command(kind, body!);
    }
    this.#pending = this.#pending.slice(end);
  }

  #print(text: string): void {
    for (const character of text) {
      if (character === '\r') this.#x = 0;
      else if (character === '\n') this.#lineFeed();
      else if (character === '\b') this.#x = Math.max(this.#x - 1, 0);
      else if (character >= ' ') {
        const width = Bun.stringWidth(character);
        if (this.#x + width > this.#columns) {
          this.#x = 0;
          this.#lineFeed();
        }
        const row = this.#screen[this.#y]!;
        row[this.#x] = character;
        if (width === 2) row[this.#x + 1] = '';
        this.#x += width;
      }
    }
  }

  #lineFeed(): void {
    if (this.#y < this.#rows - 1) this.#y += 1;
    else {
      this.#screen.shift();
      this.#screen.push(this.#blank());
    }
  }

  #blank(): string[] {
    return Array.from({ length: this.#columns }, () => ' ');
  }

  #erase(from: number): void {
    for (let y = from; y < this.#rows; y += 1) this.#screen[y] = this.#blank();
    this.#screen.length = this.#rows;
  }

  #control(mark: string, params: string, name: string): void {
    const numbers = params.split(/[:;]/u).map(Number);
    const first = numbers[0]!;
    switch (`${mark}${name}`) {
      case 'H':
        this.#y = Math.min(Math.max(first, 1), this.#rows) - 1;
        this.#x = Math.min(Math.max(numbers[1] ?? 1, 1), this.#columns) - 1;
        break;
      case 'C':
        this.#x = Math.min(this.#x + Math.max(first, 1), this.#columns - 1);
        break;
      case 'J':
        if (first === 2) this.#erase(0);
        else {
          this.#screen[this.#y]!.fill(' ', this.#x);
          this.#erase(this.#y + 1);
        }
        break;
      case 'K':
        this.#screen[this.#y]!.fill(' ', this.#x);
        break;
      case '?h':
      case '?l':
        for (const mode of numbers) {
          this.#modes.set(mode, name === 'h');
          if (mode === 1049) this.#erase(0);
        }
        break;
      case '>u':
        this.#keyboard += 1;
        break;
      case '<u':
        this.#keyboard = Math.max(this.#keyboard - Math.max(first, 1), 0);
        break;
      case '>m':
        if (first === 4) this.#modifyKeys = (numbers[1] ?? 0) > 0;
        break;
      case 'c':
        this.#answer('\u001B[?62;4c');
        break;
      case '?$p':
        this.#answer(`\u001B[?${first};0$y`);
        break;
      case '?u':
        if (this.#options.graphics) this.#answer('\u001B[?1u');
        break;
      case 't':
        this.#answerSize(first);
        break;
    }
  }

  #answerSize(question: number): void {
    const height = this.#options.cell ?? 18;
    const width = Math.round(height / 2);
    if (question === 16) this.#answer(`\u001B[6;${height};${width}t`);
    if (question === 14) {
      this.#answer(`\u001B[4;${height * this.#rows};${width * this.#columns}t`);
    }
  }

  #command(kind: string, body: string): void {
    if (kind === ']') {
      for (const [, question] of body.matchAll(/(1[01]|4;\d+);\?/gu)) {
        this.#answer(`\u001B]${question};rgb:2020/2020/2020\u001B\\`);
      }
    }
    if (kind !== '_' || !body.startsWith('G')) return;
    const keys = body.slice(1);
    if (/\ba=q\b/u.test(keys)) {
      // Pictures come over the terminal here: this one shares no memory or files with a program.
      const id = /\bi=(\d+)/u.exec(keys)?.[1];
      const works = /\bt=d\b/u.test(keys);
      if (this.#options.graphics) {
        this.#answer(`\u001B_Gi=${id};${works ? 'OK' : 'EINVAL'}\u001B\\`);
      }
    } else if (/\ba=[Tt]\b/u.test(keys)) this.pictures += 1;
  }

  #answer(reply: string): void {
    if (this.#options.answers !== false) this.pty.write(reply);
  }
}
