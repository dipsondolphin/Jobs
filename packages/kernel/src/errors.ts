/** RFC 9457 / problem+json compatible error envelope. */
export interface ProblemDetail {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  errors?: Array<{ path: string; message: string }>;
  requestId?: string;
}

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Array<{ path: string; message: string }>;
  readonly expose: boolean;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Array<{ path: string; message: string }>,
    expose = true,
  ) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.expose = expose;
  }

  toProblem(requestId?: string): ProblemDetail {
    return {
      type: `https://docs.dexxabyte.com/errors/${this.code}`,
      title: this.code.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      status: this.status,
      code: this.code,
      ...(this.expose ? { detail: this.message } : {}),
      ...(this.details ? { errors: this.details } : {}),
      ...(requestId ? { requestId } : {}),
    };
  }
}

export const badRequest = (m: string, d?: Array<{ path: string; message: string }>) =>
  new AppError(400, "bad_request", m, d);
export const validationFailed = (d: Array<{ path: string; message: string }>, m = "Request validation failed") =>
  new AppError(422, "validation_failed", m, d);
export const unauthorized = (m = "Authentication required") => new AppError(401, "unauthorized", m);
export const forbidden = (m = "You do not have permission to perform this action") => new AppError(403, "forbidden", m);
export const notFound = (m = "Resource not found") => new AppError(404, "not_found", m);
export const conflict = (m: string, code = "conflict") => new AppError(409, code, m);
export const unprocessable = (m: string, code = "unprocessable") => new AppError(422, code, m);
export const tooManyRequests = (m = "Too many requests") => new AppError(429, "rate_limited", m);
export const dependencyFailed = (service: string, m?: string) =>
  new AppError(503, "dependency_unavailable", m ?? `${service} is temporarily unavailable`);
export const internal = (m = "An unexpected error occurred") => new AppError(500, "internal_error", m, undefined, false);
