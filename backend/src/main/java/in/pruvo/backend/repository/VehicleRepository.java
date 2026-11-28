package in.pruvo.backend.repository;

import in.pruvo.backend.model.Vehicle;
import in.pruvo.backend.model.VehicleStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

public interface VehicleRepository extends JpaRepository<Vehicle, String> {

    @Query("""
        SELECT DISTINCT v FROM Vehicle v
        LEFT JOIN v.supportedLocations sl
        WHERE (v.locationId = :locationId OR sl.locationId = :locationId)
          AND v.status NOT IN :excludedStatuses
        ORDER BY v.isFeatured DESC, v.pricePerDay ASC, v.name ASC
        """)
    List<Vehicle> findByLocationAndStatusNotIn(
            @Param("locationId") String locationId,
            @Param("excludedStatuses") Collection<VehicleStatus> excludedStatuses
    );

    @Query("""
        SELECT DISTINCT v FROM Vehicle v
        LEFT JOIN v.supportedLocations sl
        WHERE (v.locationId = :locationId OR sl.locationId = :locationId)
          AND v.status = :status
        ORDER BY v.isFeatured DESC, v.pricePerDay ASC, v.name ASC
        """)
    List<Vehicle> findByLocationAndStatus(
            @Param("locationId") String locationId,
            @Param("status") VehicleStatus status
    );

    @Query("""
        SELECT DISTINCT v FROM Vehicle v
        LEFT JOIN v.supportedLocations sl
        WHERE v.locationId = :locationId OR sl.locationId = :locationId
        """)
    List<Vehicle> findAllAssignedToLocation(@Param("locationId") String locationId);

    long countByLocationId(String locationId);
}
