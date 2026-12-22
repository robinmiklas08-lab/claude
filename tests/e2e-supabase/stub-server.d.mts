export interface StubServer { url: string; port: number; address: string; close(): Promise<void> }
export function startStubServer(options?: { port?: number }): Promise<StubServer>;
