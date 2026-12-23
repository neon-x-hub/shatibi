import { NextResponse } from 'next/server';
import {
  DomainError,
  ForbiddenOperationError,
  NotFoundError,
  ValidationError,
} from '@/domain/common/errors';

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof ValidationError) {
    return NextResponse.json(
      { error: err.message, code: err.code, details: err.details },
      { status: 422 }
    );
  }
  if (err instanceof NotFoundError) {
    return NextResponse.json(
      { error: err.message, code: err.code, details: err.details },
      { status: 404 }
    );
  }
  if (err instanceof ForbiddenOperationError) {
    return NextResponse.json(
      { error: err.message, code: err.code },
      { status: 403 }
    );
  }
  if (err instanceof DomainError) {
    return NextResponse.json(
      { error: err.message, code: err.code, details: err.details },
      { status: 400 }
    );
  }
  console.error('[API Error]', err);
  return NextResponse.json(
    { error: 'حدث خطأ داخلي غير متوقع.', code: 'INTERNAL_ERROR' },
    { status: 500 }
  );
}
