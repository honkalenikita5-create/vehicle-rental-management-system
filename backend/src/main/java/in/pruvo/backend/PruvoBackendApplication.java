package in.pruvo.backend;

import in.pruvo.backend.config.AppProperties;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;

@SpringBootApplication
@EnableConfigurationProperties(AppProperties.class)
public class PruvoBackendApplication {

    public static void main(String[] args) {
        SpringApplication.run(PruvoBackendApplication.class, args);
    }
}
