package in.pruvo.backend.dto.location;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record VehicleTransferRequest(
        @NotBlank(message = "Vehicle ID is required for hub transfer.")
        String vehicleId,

        String fromHubId,

        @NotBlank(message = "Destination hub ID is required.")
        String toHubId,

        @Size(max = 500, message = "Transfer reason must not exceed 500 characters.")
        String reason
) {
}
