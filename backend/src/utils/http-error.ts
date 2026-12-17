// Creates an Error with a statusCode so the global error handler in app.ts returns that status.
export function httpError(message: string, statusCode: number) {
  return Object.assign(new Error(message), { statusCode });
}
