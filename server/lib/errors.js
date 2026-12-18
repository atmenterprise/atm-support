// A request the server refuses because of what was sent. The message is shown to the person.
export class InputError extends Error {}
export const check = (condition, message) => { if (!condition) throw new InputError(message); };
