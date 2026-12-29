/** Error safe to display directly to Discord users. */
export class UserError extends Error {
  constructor(
    message: string,
    public readonly ephemeral: boolean = true,
  ) {
    super(message);
    this.name = 'UserError';
  }
}

export function isUserError(err: unknown): err is UserError {
  return err instanceof UserError;
}
