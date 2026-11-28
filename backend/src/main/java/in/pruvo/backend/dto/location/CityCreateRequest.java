package in.pruvo.backend.dto.location;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CityCreateRequest(
        @NotBlank(message = "Indian State or Union Territory is required.")
        @Size(max = 100)
        String state,

        @NotBlank(message = "City name is required.")
        @Size(min = 2, max = 100)
        String city,

        Boolean major
) {
}
