package in.pruvo.backend.security;

import in.pruvo.backend.model.User;
import in.pruvo.backend.repository.UserRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.URI;
import java.util.List;
import java.util.Optional;

@Component
public class SessionAuthenticationFilter extends OncePerRequestFilter {

    private final SessionTokenService sessionTokenService;
    private final UserRepository userRepository;

    public SessionAuthenticationFilter(SessionTokenService sessionTokenService, UserRepository userRepository) {
        this.sessionTokenService = sessionTokenService;
        this.userRepository = userRepository;
    }

    @Override
    protected void doFilterInternal(
            @NonNull HttpServletRequest request,
            @NonNull HttpServletResponse response,
            @NonNull FilterChain filterChain
    ) throws ServletException, IOException {
        Optional<SessionTokenService.ExtractedToken> extractedOpt = sessionTokenService.extractToken(request);
        if (extractedOpt.isEmpty()) {
            filterChain.doFilter(request, response);
            return;
        }

        SessionTokenService.ExtractedToken extracted = extractedOpt.get();
        if (!extracted.fromBearerHeader() && !isSameOriginMutationAllowed(request)) {
            filterChain.doFilter(request, response);
            return;
        }

        Optional<SessionTokenService.SessionPayload> payloadOpt = sessionTokenService.verifyToken(extracted.token());
        if (payloadOpt.isEmpty()) {
            filterChain.doFilter(request, response);
            return;
        }

        Optional<User> userOpt = userRepository.findById(payloadOpt.get().uid());
        if (userOpt.isPresent() && userOpt.get().isActive()) {
            User user = userOpt.get();
            List<SimpleGrantedAuthority> authorities = List.of(
                    new SimpleGrantedAuthority("ROLE_" + user.getRole().name())
            );
            UsernamePasswordAuthenticationToken authentication =
                    new UsernamePasswordAuthenticationToken(user, null, authorities);
            authentication.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
            SecurityContextHolder.getContext().setAuthentication(authentication);
        }

        filterChain.doFilter(request, response);
    }

    private boolean isSameOriginMutationAllowed(HttpServletRequest request) {
        String method = request.getMethod() != null ? request.getMethod().toUpperCase() : "GET";
        if ("GET".equals(method) || "HEAD".equals(method) || "OPTIONS".equals(method)) {
            return true;
        }
        String requestedWith = request.getHeader("X-Requested-With");
        if (requestedWith != null && !requestedWith.isBlank()) {
            return true;
        }
        String origin = request.getHeader(HttpHeaders.ORIGIN);
        if (origin == null || origin.isBlank()) {
            return true;
        }
        String forwardedHost = request.getHeader("X-Forwarded-Host");
        String hostHeader = forwardedHost != null && !forwardedHost.isBlank()
                ? forwardedHost
                : request.getHeader(HttpHeaders.HOST);
        if (hostHeader == null || hostHeader.isBlank()) {
            return false;
        }
        String expectedHost = hostHeader.split(",")[0].trim().toLowerCase();
        try {
            URI uri = URI.create(origin);
            String originHost = uri.getPort() > 0
                    ? uri.getHost() + ":" + uri.getPort()
                    : uri.getHost();
            return originHost != null && originHost.toLowerCase().equals(expectedHost);
        } catch (Exception ex) {
            return false;
        }
    }
}
