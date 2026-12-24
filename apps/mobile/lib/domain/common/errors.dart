class DomainError implements Exception {
  final String code;
  final String message;
  final Object? details;

  const DomainError(this.code, this.message, [this.details]);

  @override
  String toString() => '$code: $message';
}

class ValidationError extends DomainError {
  const ValidationError(super.code, super.message, [super.details]);
}

class NotFoundError extends DomainError {
  NotFoundError(String resource, String id)
      : super('NOT_FOUND', '$resource not found: $id');
}
