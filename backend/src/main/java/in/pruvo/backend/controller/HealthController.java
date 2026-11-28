package in.pruvo.backend.controller;

import org.springframework.core.env.Environment;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class HealthController {

    private final Environment environment;

    public HealthController(Environment environment) {
        this.environment = environment;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        List<String> profiles = Arrays.asList(environment.getActiveProfiles());
        return Map.of(
                "status", "UP",
                "service", "pruvo-backend",
                "profiles", profiles,
                "timestamp", Instant.now().toString()
        );
    }
}
