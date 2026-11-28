package in.pruvo.backend.repository;

import in.pruvo.backend.model.Booking;
import in.pruvo.backend.model.BookingStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

public interface BookingRepository extends JpaRepository<Booking, String> {

    long countByPickupLocationIdOrReturnLocationId(String pickupLocationId, String returnLocationId);

    List<Booking> findByPickupLocationIdOrReturnLocationIdOrderByCreatedAtDesc(
            String pickupLocationId,
            String returnLocationId
    );

    @Query("""
        SELECT DISTINCT b.vehicle.id FROM Booking b
        WHERE b.vehicle.id IN :vehicleIds
          AND b.status IN :blockingStatuses
          AND b.pickupAt < :returnAt
          AND b.returnAt > :pickupAt
        """)
    List<String> findOverlappingVehicleIds(
            @Param("vehicleIds") Collection<String> vehicleIds,
            @Param("blockingStatuses") Collection<BookingStatus> blockingStatuses,
            @Param("pickupAt") Instant pickupAt,
            @Param("returnAt") Instant returnAt
    );
}
