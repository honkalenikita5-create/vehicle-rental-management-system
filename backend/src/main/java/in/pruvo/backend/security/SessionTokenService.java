package in.pruvo.backend.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.pruvo.backend.config.AppProperties;
import in.pruvo.backend.model.User;
import in.pruvo.backend.model.UserRole;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URLEncoder;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;

@Service
public class SessionTokenService {

    public static final Duration DEFAULT_SESSION_TTL = Duration.ofDays(7);
    public static final Duration SHORT_SESSION_TTL = Duration.ofHours(24);
    private static final String HMAC_ALGORITHM = "HmacSHA256";

    private final AppProperties appProperties;
    private final ObjectMapper objectMapper;
    private final byte[] signingKey;

    public SessionTokenService(AppProperties appProperties, ObjectMapper objectMapper) {
        this.appProperties = appProperties;
        this.objectMapper = objectMapper;
        String configuredSecret = appProperties.sessionSecret();
        if (configuredSecret != null && configuredSecret.trim().length() >= 24) {
            this.signingKey = configuredSecret.trim().getBytes(StandardCharsets.UTF_8);
        } else {
            byte[] randomKey = new byte[32];
            new SecureRandom().nextBytes(randomKey);
            this.signingKey = randomKey;
        }
    }

    public record SessionPayload(String uid, UserRole role, long exp) {
    }

    public record ExtractedToken(String token, boolean fromBearerHeader) {
    }

    public String signToken(User user, boolean rememberMe) {
        if (user == null) {
            throw new IllegalArgumentException("User must not be null when signing a session token.");
        }
        Duration ttl = rememberMe ? DEFAULT_SESSION_TTL : SHORT_SESSION_TTL;
        return signToken(user.getId(), user.getUserRole(), ttl);
    }

    public String signToken(String userId, UserRole role, Duration ttl) {
        try {
            long expiresAt = Instant.now().plus(ttl != null ? ttl : DEFAULT_SESSION_TTL).toEpochMilli();
            SessionPayload payload = new SessionPayload(userId, role, expiresAt);
            byte[] jsonBytes = objectMapper.writeValueAsBytes(payload);
            String encodedPayload = Base64.getUrlEncoder().withoutPadding().encodeToString(jsonBytes);
            String signature = signHmac(encodedPayload);
            return encodedPayload + "." + signature;
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to sign session token.", ex);
        }
    }

    public Optional<SessionPayload> verifyToken(String token) {
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }
        int dotIndex = token.indexOf('.');
        if (dotIndex <= 0 || dotIndex >= token.length() - 1) {
            return Optional.empty();
        }
        String encodedPayload = token.substring(0, dotIndex);
        String providedSig = token.substring(dotIndex + 1);
        try {
            String expectedSig = signHmac(encodedPayload);
            byte[] providedBytes = providedSig.getBytes(StandardCharsets.UTF_8);
            byte[] expectedBytes = expectedSig.getBytes(StandardCharsets.UTF_8);
            if (!MessageDigest.isEqual(providedBytes, expectedBytes)) {
                return Optional.empty();
            }
            byte[] payloadBytes = Base64.getUrlDecoder().decode(encodedPayload);
            SessionPayload payload = objectMapper.readValue(payloadBytes, SessionPayload.class);
            if (payload.uid() == null || payload.uid().isBlank() || payload.role() == null) {
                return Optional.empty();
            }
            if (payload.exp() < Instant.now().toEpochMilli()) {
                return Optional.empty();
            }
            return Optional.of(payload);
        } catch (Exception ex) {
            return Optional.empty();
        }
    }

    public Optional<ExtractedToken> extractToken(HttpServletRequest request) {
        String authHeader = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (authHeader != null && authHeader.startsWith("Bearer ")) {
            String bearer = authHeader.substring(7).trim();
            if (!bearer.isEmpty()) {
                return Optional.of(new ExtractedToken(bearer, true));
            }
        }
        Cookie[] cookies = request.getCookies();
        if (cookies != null) {
            String cookieName = appProperties.sessionCookieName();
            for (Cookie cookie : cookies) {
                if (cookieName.equals(cookie.getName()) && cookie.getValue() != null && !cookie.getValue().isBlank()) {
                    String decoded = URLDecoder.decode(cookie.getValue(), StandardCharsets.UTF_8);
                    return Optional.of(new ExtractedToken(decoded, false));
                }
            }
        }
        return Optional.empty();
    }

    public void setSessionCookie(HttpServletRequest request, HttpServletResponse response, String token, boolean rememberMe) {
        Long maxAgeSeconds = rememberMe ? DEFAULT_SESSION_TTL.toSeconds() : null;
        String encoded = URLEncoder.encode(token, StandardCharsets.UTF_8);
        response.setHeader(HttpHeaders.SET_COOKIE, buildCookieHeader(request, encoded, maxAgeSeconds, false));
    }

    public void clearSessionCookie(HttpServletRequest request, HttpServletResponse response) {
        response.setHeader(HttpHeaders.SET_COOKIE, buildCookieHeader(request, "", 0L, true));
    }

    private String buildCookieHeader(
            HttpServletRequest request,
            String value,
            Long maxAgeSeconds,
            boolean expired
    ) {
        StringBuilder sb = new StringBuilder();
        sb.append(appProperties.sessionCookieName()).append('=').append(value);
        sb.append("; Path=/; HttpOnly");
        if (isHttpsRequest(request)) {
            sb.append("; SameSite=None; Secure; Partitioned");
        } else {
            sb.append("; SameSite=Lax");
        }
        if (maxAgeSeconds != null) {
            sb.append("; Max-Age=").append(maxAgeSeconds);
        }
        if (expired) {
            sb.append("; Expires=Thu, 01 Jan 1970 00:00:00 GMT");
        }
        return sb.toString();
    }

    private boolean isHttpsRequest(HttpServletRequest request) {
        if (request == null) {
            return false;
        }
        if (request.isSecure()) {
            return true;
        }
        String forwardedProto = request.getHeader("X-Forwarded-Proto");
        if (forwardedProto != null && !forwardedProto.isBlank()) {
            String first = forwardedProto.split(",")[0].trim().toLowerCase();
            if ("https".equals(first)) {
                return true;
            }
        }
        String origin = request.getHeader(HttpHeaders.ORIGIN);
        return origin != null && origin.startsWith("https://");
    }

    private String signHmac(String encodedPayload) throws Exception {
        Mac mac = Mac.getInstance(HMAC_ALGORITHM);
        mac.init(new SecretKeySpec(signingKey, HMAC_ALGORITHM));
        byte[] digest = mac.doFinal(encodedPayload.getBytes(StandardCharsets.UTF_8));
        return Base64.getUrlEncoder().withoutPadding().encodeToString(digest);
    }
}
