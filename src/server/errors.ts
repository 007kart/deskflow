export type ServiceErrorCode = "NOT_FOUND" | "FORBIDDEN" | "INVALID" | "UNAVAILABLE";

export class ServiceError extends Error {
  constructor(
    public readonly code: ServiceErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

const HTTP_STATUS: Record<ServiceErrorCode, number> = {
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  INVALID: 422,
  UNAVAILABLE: 503,
};

export function httpStatusFor(error: ServiceError): number {
  return HTTP_STATUS[error.code];
}
