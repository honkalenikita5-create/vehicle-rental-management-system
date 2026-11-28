package in.pruvo.backend.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;

@ConfigurationProperties(prefix = "pruvo")
public record AppProperties(
        List<String> corsAllowedOrigins,
        String sessionCookieName,
        String sessionSecret,
        String uploadDir
) {
    public AppProperties {
        if (corsAllowedOrigins == null || corsAllowedOrigins.isEmpty()) {
            corsAllowedOrigins = List.of("http://localhost:3000", "http://localhost:5173");
        }
        if (sessionCookieName == null || sessionCookieName.isBlank()) {
            sessionCookieName = "driveease_session";
        }
        if (uploadDir == null || uploadDir.isBlank()) {
            uploadDir = "./data/uploads";
        }
    }
}
