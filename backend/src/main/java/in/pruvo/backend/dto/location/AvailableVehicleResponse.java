package in.pruvo.backend.dto.location;

import com.fasterxml.jackson.annotation.JsonProperty;
import in.pruvo.backend.model.Vehicle;

import java.math.BigDecimal;

public record AvailableVehicleResponse(
        String id,
        String name,
        String brand,
        String model,
        String variant,
        Integer year,
        String categorySlug,
        String fuelType,
        String transmission,
        Integer seatingCapacity,
        String luggageCapacity,
        BigDecimal pricePerDay,
        BigDecimal securityDeposit,
        String locationId,
        String status,
        String registrationNumber,
        String mileageKmplOrRange,
        @JsonProperty("isFeatured") boolean isFeatured
) {
    public static AvailableVehicleResponse from(Vehicle vehicle) {
        return new AvailableVehicleResponse(
                vehicle.getId(),
                vehicle.getName(),
                vehicle.getBrand(),
                vehicle.getModel(),
                vehicle.getVariant(),
                vehicle.getYear(),
                vehicle.getCategorySlug(),
                vehicle.getFuelType().getDbValue(),
                vehicle.getTransmission().getDbValue(),
                vehicle.getSeatingCapacity(),
                vehicle.getLuggageCapacity(),
                vehicle.getPricePerDay(),
                vehicle.getSecurityDeposit(),
                vehicle.getLocationId(),
                vehicle.getStatus().getDbValue(),
                vehicle.getRegistrationNumber(),
                vehicle.getMileageKmplOrRange(),
                vehicle.isFeatured()
        );
    }
}
