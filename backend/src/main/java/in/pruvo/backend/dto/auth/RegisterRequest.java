package in.pruvo.backend.dto.auth;

public record RegisterRequest(
        String fullName,
        String email,
        String phone,
        String password,
        String confirmPassword,
        Boolean acceptTerms,
        String referralCode
) {
}
