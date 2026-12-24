export class Refusal extends Error {
  constructor(readonly status: number, readonly reason: string, message: string) { super(message); }
}
