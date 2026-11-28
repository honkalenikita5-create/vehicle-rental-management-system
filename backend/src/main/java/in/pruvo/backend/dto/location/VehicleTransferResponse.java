package in.pruvo.backend.dto.location;

import in.pruvo.backend.model.VehicleTransferLog;

import java.time.Instant;

public record VehicleTransferResponse(
        String id,
        String vehicleId,
        String vehicleName,
        String registrationNumber,
        String fromLocationId,
        String fromHubName,
        String toLocationId,
        String toHubName,
        String transferredByAdminId,
        String reason,
        Instant transferredAt
) {
    public static VehicleTransferResponse from(VehicleTransferLog log) {
        return new VehicleTransferResponse(
                log.getId(),
                log.getVehicleId(),
                log.getVehicleName(),
                log.getRegistrationNumber(),
                log.getFromLocationId(),
                log.getFromHubName(),
                log.getToLocationId(),
                log.getToHubName(),
                log.getTransferredByAdminId(),
                log.getReason(),
                log.getTransferredAt()
        );
    }
}
