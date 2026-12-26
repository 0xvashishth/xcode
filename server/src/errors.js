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
export const unauthorized = (message = 'Authentication required') => new HttpError(401, message);
export const forbidden = (message = 'Forbidden') => new HttpError(403, message);
export const conflict = (message) => new HttpError(409, message);
export const unprocessable = (message, details) => new HttpError(422, message, details);
export const tooMany = (message = 'Too many requests, please slow down') => new HttpError(429, message);
export const badGateway = (message) => new HttpError(502, message);
export const gatewayTimeout = (message = 'The AI provider took too long to respond') => new HttpError(504, message);
