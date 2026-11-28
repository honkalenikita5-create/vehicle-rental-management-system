package in.pruvo.backend.dto.location;

import com.fasterxml.jackson.annotation.JsonProperty;
import in.pruvo.backend.model.PickupLocation;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;

public record PickupLocationResponse(
        String locationId,
        String id,
        String hubCode,
        String state,
        String city,
        String district,
        String branchName,
        String hubName,
        String name,
        String completeAddress,
        String address,
        String pinCode,
        String contactNumber,
        String phone,
        Double latitude,
        Double longitude,
        String openingTime,
        String closingTime,
        String operatingDays,
        String businessHours,
        String hours,
        @JsonProperty("isOpenNow") boolean isOpenNow,
        List<String> availableVehicleCategories,
        @JsonProperty("isActive") boolean isActive,
        @JsonProperty("isDemo") boolean isDemo,
        @JsonProperty("isArchived") boolean isArchived,
        long vehicleCount,
        long availableVehicleCount,
        long bookingCount,
        Double distanceKm,
        Instant createdAt,
        Instant updatedAt
) {
    public static PickupLocationResponse from(
            PickupLocation entity,
            long vehicleCount,
            long availableVehicleCount,
            long bookingCount
    ) {
        return from(entity, vehicleCount, availableVehicleCount, bookingCount, null);
    }

    public static PickupLocationResponse from(
            PickupLocation entity,
            long vehicleCount,
            long availableVehicleCount,
            long bookingCount,
            Double distanceKm
    ) {
        String businessHours = entity.getBusinessHours();
        String rawCategories = entity.getAvailableVehicleCategories();
        List<String> categories = rawCategories == null || rawCategories.isBlank()
                ? List.of()
                : Arrays.stream(rawCategories.split(","))
                        .map(String::trim)
                        .filter(s -> !s.isEmpty())
                        .toList();

        return new PickupLocationResponse(
                entity.getLocationId(),
                entity.getLocationId(),
                entity.getHubCode(),
                entity.getState(),
                entity.getCity(),
                entity.getDistrict(),
                entity.getBranchName(),
                entity.getBranchName(),
                entity.getBranchName(),
                entity.getCompleteAddress(),
                entity.getCompleteAddress(),
                entity.getPinCode(),
                entity.getContactNumber(),
                entity.getContactNumber(),
                entity.getLatitude(),
                entity.getLongitude(),
                entity.getOpeningTime(),
                entity.getClosingTime(),
                entity.getOperatingDays(),
                businessHours,
                businessHours,
                entity.isOperationalNow(),
                categories,
                entity.isActive(),
                entity.isDemo(),
                entity.isArchived(),
                vehicleCount,
                availableVehicleCount,
                bookingCount,
                distanceKm,
                entity.getCreatedAt(),
                entity.getUpdatedAt()
        );
    }
}
