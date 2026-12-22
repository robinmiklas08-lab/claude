export interface AppProcess { url: string; pid: number | undefined; stop(): Promise<void>; logs(): string }
export function assertLoopbackStub(url: string): void;
export function buildStubEnv(base?: Record<string, string | undefined>): Record<string, string>;
export function assertPortFree(port: number): Promise<void>;
export function buildApp(): Promise<void>;
export function startApp(options?: { port?: number; readyTimeoutMs?: number; auth?: boolean | 'google' }): Promise<AppProcess>;
