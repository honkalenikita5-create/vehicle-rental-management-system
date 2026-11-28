package in.pruvo.backend.controller;

import in.pruvo.backend.dto.auth.AuthSessionResponse;
import in.pruvo.backend.dto.auth.LoginRequest;
import in.pruvo.backend.dto.auth.RegisterRequest;
import in.pruvo.backend.dto.auth.UserResponse;
import in.pruvo.backend.model.User;
import in.pruvo.backend.security.SessionTokenService;
import in.pruvo.backend.service.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final SessionTokenService sessionTokenService;

    public AuthController(AuthService authService, SessionTokenService sessionTokenService) {
        this.authService = authService;
        this.sessionTokenService = sessionTokenService;
    }

    @PostMapping("/register")
    public ResponseEntity<AuthSessionResponse> register(
            @RequestBody RegisterRequest request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        AuthService.AuthResult result = authService.registerCustomer(request);
        sessionTokenService.setSessionCookie(httpRequest, httpResponse, result.token(), result.rememberMe());
        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(new AuthSessionResponse(result.user(), result.token()));
    }

    @PostMapping("/login")
    public ResponseEntity<AuthSessionResponse> login(
            @RequestBody LoginRequest request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        AuthService.AuthResult result = authService.login(request);
        sessionTokenService.setSessionCookie(httpRequest, httpResponse, result.token(), result.rememberMe());
        return ResponseEntity.ok(new AuthSessionResponse(result.user(), result.token()));
    }

    @PostMapping("/logout")
    public ResponseEntity<Map<String, String>> logout(
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse
    ) {
        sessionTokenService.clearSessionCookie(httpRequest, httpResponse);
        SecurityContextHolder.clearContext();
        return ResponseEntity.ok(Map.of("message", "Logged out successfully."));
    }

    @GetMapping("/me")
    public ResponseEntity<AuthSessionResponse> me(
            Authentication authentication,
            HttpServletResponse httpResponse
    ) {
        httpResponse.setHeader(HttpHeaders.CACHE_CONTROL, "private, no-store");
        if (authentication == null || !(authentication.getPrincipal() instanceof User authenticatedUser)) {
            return ResponseEntity.ok(new AuthSessionResponse(null, null));
        }
        String freshToken = authService.signTokenForUser(authenticatedUser);
        return ResponseEntity.ok(new AuthSessionResponse(UserResponse.from(authenticatedUser), freshToken));
    }

    @GetMapping("/admin-status")
    public ResponseEntity<Map<String, Boolean>> adminStatus() {
        return ResponseEntity.ok(Map.of("hasAdmin", authService.hasAdminAccount()));
    }
}
