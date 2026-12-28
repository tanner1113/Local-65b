export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class PathTraversalError extends AppError {
  constructor(message = 'Path is outside the grievance root') {
    super(400, 'PATH_TRAVERSAL', message);
    this.name = 'PathTraversalError';
  }
}

export class InvalidNameError extends AppError {
  constructor(message: string) {
    super(400, 'INVALID_NAME', message);
    this.name = 'InvalidNameError';
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(404, 'NOT_FOUND', message);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(409, 'CONFLICT', message);
    this.name = 'ConflictError';
  }
}

export class RootNotConfiguredError extends AppError {
  constructor() {
    super(409, 'ROOT_NOT_CONFIGURED', 'Choose a grievance root folder in Settings before filing.');
    this.name = 'RootNotConfiguredError';
  }
}
