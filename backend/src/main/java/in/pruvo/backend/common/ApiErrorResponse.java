package in.pruvo.backend.common;

public record ApiErrorResponse(
        String error,
        int status
) {
}
