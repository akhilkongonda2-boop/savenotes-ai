import { HttpErrorResponse } from '@angular/common/http';

export function extractErrorMessage(error: unknown, fallback = 'Something went wrong'): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) {
      return 'Cannot reach the API server. Make sure the backend is running on port 5000.';
    }

    const body = error.error;
    if (body && typeof body === 'object' && typeof body.message === 'string' && body.message) {
      return body.message;
    }

    if (typeof body === 'string' && body.trim()) {
      return body;
    }
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return fallback;
}
