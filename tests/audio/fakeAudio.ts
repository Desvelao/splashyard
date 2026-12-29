/** Just enough of Web Audio to see what is played, how loud and from where. */

export class Param {
  value = 0;
  setValueAtTime(value: number): void {
    this.value = value;
  }
  setTargetAtTime(value: number): void {
    this.value = value;
  }
  exponentialRampToValueAtTime(): void {}
  cancelScheduledValues(): void {}
}

export class Node {
  readonly gain = new Param();
  readonly frequency = new Param();
  readonly Q = new Param();
  readonly pan = new Param();
  readonly targets: Node[] = [];
  buffer: unknown = null;
  loop = false;
  type = '';
  started = false;
  stopped = false;

  constructor(readonly kind: string) {}

  connect(target: Node): Node {
    this.targets.push(target);
    return target;
  }
  disconnect(): void {
    this.targets.length = 0;
  }
  start(): void {
    this.started = true;
  }
  stop(): void {
    this.stopped = true;
  }
}

export class FakeContext {
  currentTime = 0;
  state: 'running' | 'suspended' = 'suspended';
  readonly sampleRate = 100;
  readonly destination = new Node('destination');
  readonly nodes: Node[] = [];

  private make(kind: string): Node {
    const node = new Node(kind);
    this.nodes.push(node);
    return node;
  }
  createGain = () => this.make('gain');
  createOscillator = () => this.make('oscillator');
  createBiquadFilter = () => this.make('filter');
  createBufferSource = () => this.make('source');
  createDynamicsCompressor = () => this.make('compressor');
  createStereoPanner = () => this.make('panner');
  createBuffer = (_channels: number, length: number) => {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  };

  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.state = 'suspended';
    return Promise.resolve();
  }

  of(kind: string): Node[] {
    return this.nodes.filter((node) => node.kind === kind);
  }
}
