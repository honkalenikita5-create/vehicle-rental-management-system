package in.pruvo.backend.dto.auth;

public record LoginRequest(
        String email,
        String password,
        String portal,
        Boolean rememberMe
) {
}
