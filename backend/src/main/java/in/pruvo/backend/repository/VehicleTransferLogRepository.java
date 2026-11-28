package in.pruvo.backend.repository;

import in.pruvo.backend.model.VehicleTransferLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface VehicleTransferLogRepository extends JpaRepository<VehicleTransferLog, String> {

    List<VehicleTransferLog> findAllByOrderByTransferredAtDesc();

    List<VehicleTransferLog> findByVehicleIdOrderByTransferredAtDesc(String vehicleId);

    List<VehicleTransferLog> findByFromLocationIdOrToLocationIdOrderByTransferredAtDesc(
            String fromLocationId,
            String toLocationId
    );
}
