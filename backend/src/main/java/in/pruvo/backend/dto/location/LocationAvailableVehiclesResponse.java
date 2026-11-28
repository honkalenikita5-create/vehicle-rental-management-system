package in.pruvo.backend.dto.location;

import java.time.Instant;
import java.util.List;

public record LocationAvailableVehiclesResponse(
        PickupLocationResponse location,
        Instant pickupAt,
        Instant returnAt,
        int availableCount,
        List<AvailableVehicleResponse> vehicles,
        String message
) {
}
