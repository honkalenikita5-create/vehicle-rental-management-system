package in.pruvo.backend.service;

import in.pruvo.backend.common.ApiException;
import in.pruvo.backend.dto.auth.LoginRequest;
import in.pruvo.backend.dto.auth.RegisterRequest;
import in.pruvo.backend.dto.auth.UserResponse;
import in.pruvo.backend.model.Customer;
import in.pruvo.backend.model.User;
import in.pruvo.backend.model.UserRole;
import in.pruvo.backend.repository.UserRepository;
import in.pruvo.backend.security.SessionTokenService;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.util.regex.Pattern;

@Service
public class AuthService {

    private static final Pattern EMAIL_PATTERN =
            Pattern.compile("^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$");
    private static final Pattern INDIAN_PHONE_NORMALIZED_PATTERN =
            Pattern.compile("^\\+91[6-9]\\d{9}$");
    private static final Pattern INDIAN_TEN_DIGIT_PATTERN =
            Pattern.compile("^[6-9]\\d{9}$");

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final SessionTokenService sessionTokenService;

    public AuthService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            SessionTokenService sessionTokenService
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.sessionTokenService = sessionTokenService;
    }

    public record AuthResult(UserResponse user, String token, boolean rememberMe) {
    }

    @Transactional
    public AuthResult registerCustomer(RegisterRequest request) {
        if (request == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Registration details are required.");
        }

        String fullName = request.fullName() != null ? request.fullName().trim() : "";
        if (fullName.length() < 2 || fullName.length() > 100) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Full name must be between 2 and 100 characters.");
        }

        String normalizedEmail = validateAndNormalizeEmail(request.email());
        String normalizedPhone = validateAndNormalizeIndianPhone(request.phone());
        validatePasswordStrength(request.password());

        if (!request.password().equals(request.confirmPassword())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Password and Confirm Password must match.");
        }
        if (!Boolean.TRUE.equals(request.acceptTerms())) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "You must accept the Terms and Conditions to create an account."
            );
        }

        if (userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new ApiException(HttpStatus.CONFLICT, "An account with this email address already exists.");
        }

        // Public registration strictly assigns CUSTOMER role only.
        User user = new Customer(
                fullName,
                normalizedEmail,
                normalizedPhone,
                passwordEncoder.encode(request.password())
        );
        user.setActive(true);

        User saved = userRepository.saveAndFlush(user);
        String token = sessionTokenService.signToken(
                saved.getId(),
                saved.getUserRole(),
                SessionTokenService.DEFAULT_SESSION_TTL
        );

        return new AuthResult(UserResponse.from(saved), token, true);
    }

    @Transactional(readOnly = true)
    public AuthResult login(LoginRequest request) {
        if (request == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Login credentials are required.");
        }

        String normalizedEmail = validateAndNormalizeEmail(request.email());
        String password = request.password();
        if (password == null || password.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Password is required.");
        }

        User user = userRepository.findByEmailIgnoreCase(normalizedEmail)
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "Invalid email address or password."));

        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Invalid email address or password.");
        }

        if (!user.isActive()) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "This account has been deactivated. Contact PRUVO support."
            );
        }

        boolean adminPortalRequested = "ADMIN".equalsIgnoreCase(
                request.portal() != null ? request.portal().trim() : ""
        );
        if (adminPortalRequested && user.getRole() != UserRole.ADMIN) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "Administrator privileges required. Customer accounts cannot access the Admin Portal."
            );
        }
        if (!adminPortalRequested && user.getRole() != UserRole.CUSTOMER) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "Please use the Admin Login tab to sign in to an administrator account."
            );
        }

        boolean rememberMe = !Boolean.FALSE.equals(request.rememberMe());
        Duration ttl = rememberMe
                ? SessionTokenService.DEFAULT_SESSION_TTL
                : SessionTokenService.SHORT_SESSION_TTL;
        String token = sessionTokenService.signToken(user.getId(), user.getRole(), ttl);

        return new AuthResult(UserResponse.from(user), token, rememberMe);
    }

    @Transactional(readOnly = true)
    public boolean hasAdminAccount() {
        return userRepository.countByRole(UserRole.ADMIN) > 0;
    }

    public String signTokenForUser(User user) {
        return sessionTokenService.signToken(
                user.getId(),
                user.getRole(),
                SessionTokenService.DEFAULT_SESSION_TTL
        );
    }

    private String validateAndNormalizeEmail(String rawEmail) {
        String normalized = rawEmail != null ? rawEmail.trim().toLowerCase() : "";
        if (normalized.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Email address is required.");
        }
        if (normalized.length() > 160 || !EMAIL_PATTERN.matcher(normalized).matches()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Enter a valid email address.");
        }
        return normalized;
    }

    private String validateAndNormalizeIndianPhone(String rawPhone) {
        String raw = rawPhone != null ? rawPhone.trim() : "";
        if (raw.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Phone number is required.");
        }
        String digits = raw.replaceAll("[\\s\\-()]", "");
        String normalized;
        if (digits.startsWith("+91")) {
            normalized = digits;
        } else if (digits.startsWith("91") && digits.length() == 12) {
            normalized = "+" + digits;
        } else if (digits.startsWith("0") && digits.length() == 11) {
            normalized = "+91" + digits.substring(1);
        } else if (INDIAN_TEN_DIGIT_PATTERN.matcher(digits).matches()) {
            normalized = "+91" + digits;
        } else {
            normalized = digits;
        }

        if (!INDIAN_PHONE_NORMALIZED_PATTERN.matcher(normalized).matches()) {
            throw new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "Enter a valid 10-digit Indian mobile number (starting with 6–9)."
            );
        }
        return normalized;
    }

    private void validatePasswordStrength(String password) {
        if (password == null || password.length() < 8) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Password must be at least 8 characters long.");
        }
        if (password.length() > 128) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Password must be 128 characters or fewer.");
        }
        boolean hasUpper = false;
        boolean hasLower = false;
        boolean hasDigit = false;
        boolean hasSpecial = false;
        for (int i = 0; i < password.length(); i++) {
            char c = password.charAt(i);
            if (Character.isUpperCase(c)) hasUpper = true;
            else if (Character.isLowerCase(c)) hasLower = true;
            else if (Character.isDigit(c)) hasDigit = true;
            else hasSpecial = true;
        }
        if (!hasUpper) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Password must include at least one uppercase letter.");
        }
        if (!hasLower) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Password must include at least one lowercase letter.");
        }
        if (!hasDigit) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Password must include at least one number.");
        }
        if (!hasSpecial) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Password must include at least one special character.");
        }
    }
}
