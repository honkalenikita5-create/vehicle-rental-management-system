package in.pruvo.backend.dto.location;

import in.pruvo.backend.model.Booking;

import java.math.BigDecimal;
import java.time.Instant;

public record HubBookingSummaryResponse(
        String id,
        String bookingCode,
        String customerName,
        String customerEmail,
        String vehicleId,
        String vehicleName,
        String registrationNumber,
        String pickupLocationId,
        String returnLocationId,
        Instant pickupAt,
        Instant returnAt,
        Integer rentalDays,
        BigDecimal totalEstimatedAmount,
        String status,
        Instant createdAt
) {
    public static HubBookingSummaryResponse from(Booking booking) {
        return new HubBookingSummaryResponse(
                booking.getId(),
                booking.getBookingCode(),
                booking.getCustomer() != null ? booking.getCustomer().getFullName() : "Customer",
                booking.getCustomer() != null ? booking.getCustomer().getEmail() : null,
                booking.getVehicle() != null ? booking.getVehicle().getId() : null,
                booking.getVehicle() != null ? booking.getVehicle().getName() : null,
                booking.getVehicle() != null ? booking.getVehicle().getRegistrationNumber() : null,
                booking.getPickupLocationId(),
                booking.getReturnLocationId(),
                booking.getPickupAt(),
                booking.getReturnAt(),
                booking.getRentalDays(),
                booking.getTotalEstimatedAmount(),
                booking.getStatus().name(),
                booking.getCreatedAt()
        );
    }
}
