package in.pruvo.backend.dto.location;

import jakarta.validation.constraints.NotEmpty;

import java.util.List;

public record HubVehicleAssignRequest(
        @NotEmpty(message = "At least one vehicle ID must be provided.")
        List<String> vehicleIds,
        Boolean replaceExisting
) {
}
