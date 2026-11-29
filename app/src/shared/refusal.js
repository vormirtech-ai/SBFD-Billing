// A refusal: the till saying no, in words the staff can act on. Carries
// optional hints (needPin, needReason, focus, status) for the screen.
export class Refusal extends Error {
  constructor(message, extra = {}) { super(message); this.refusal = true; Object.assign(this, extra); }
}
export const refuse = (msg, extra) => { throw new Refusal(msg, extra); };
