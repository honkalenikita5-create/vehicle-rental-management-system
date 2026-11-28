package in.pruvo.backend.dto.auth;

public record AuthSessionResponse(
        UserResponse user,
        String token
) {
}
