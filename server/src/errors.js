/**
 * Error carrying an HTTP status so route handlers can simply `throw` and let
 * the central error middleware translate it into a JSON response.
 */
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    if (details !== undefined) this.details = details;
  }
}

export const badRequest = (message, details) => new HttpError(400, message, details);
export const notFound = (message = 'Not found') => new HttpError(404, message);
export const unavailable = (message) => new HttpError(503, message);
