package in.pruvo.backend.dto.location;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotNull;

public record LocationStatusUpdateRequest(
        @NotNull(message = "isActive status is required.")
        @JsonProperty("isActive")
        Boolean isActive
) {
}
