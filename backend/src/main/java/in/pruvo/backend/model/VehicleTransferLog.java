package in.pruvo.backend.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(
    name = "vehicle_transfer_logs",
    indexes = {
        @Index(name = "idx_transfer_vehicle", columnList = "vehicle_id, transferred_at"),
        @Index(name = "idx_transfer_from_loc", columnList = "from_location_id"),
        @Index(name = "idx_transfer_to_loc", columnList = "to_location_id")
    }
)
public class VehicleTransferLog extends BaseEntity {

    @Id
    @Column(name = "id", length = 64, nullable = false, updatable = false)
    private String id;

    @NotBlank
    @Size(max = 64)
    @Column(name = "vehicle_id", length = 64, nullable = false)
    private String vehicleId;

    @NotBlank
    @Size(max = 160)
    @Column(name = "vehicle_name", length = 160, nullable = false)
    private String vehicleName;

    @NotBlank
    @Size(max = 32)
    @Column(name = "registration_number", length = 32, nullable = false)
    private String registrationNumber;

    @Size(max = 64)
    @Column(name = "from_location_id", length = 64)
    private String fromLocationId;

    @Size(max = 160)
    @Column(name = "from_hub_name", length = 160)
    private String fromHubName;

    @NotBlank
    @Size(max = 64)
    @Column(name = "to_location_id", length = 64, nullable = false)
    private String toLocationId;

    @NotBlank
    @Size(max = 160)
    @Column(name = "to_hub_name", length = 160, nullable = false)
    private String toHubName;

    @Size(max = 64)
    @Column(name = "transferred_by_admin_id", length = 64)
    private String transferredByAdminId;

    @Size(max = 500)
    @Column(name = "reason", length = 500)
    private String reason;

    @NotNull
    @Column(name = "transferred_at", nullable = false)
    private Instant transferredAt;

    public VehicleTransferLog() {
    }

    @PrePersist
    protected void ensureLogDefaults() {
        if (this.id == null || this.id.isBlank()) {
            this.id = "xfr-" + UUID.randomUUID().toString().substring(0, 8);
        }
        if (this.transferredAt == null) {
            this.transferredAt = Instant.now();
        }
    }

    @Override
    public String getId() {
        return id;
    }

    @Override
    public void setId(String id) {
        this.id = id;
    }

    public String getVehicleId() {
        return vehicleId;
    }

    public void setVehicleId(String vehicleId) {
        this.vehicleId = vehicleId;
    }

    public String getVehicleName() {
        return vehicleName;
    }

    public void setVehicleName(String vehicleName) {
        this.vehicleName = vehicleName;
    }

    public String getRegistrationNumber() {
        return registrationNumber;
    }

    public void setRegistrationNumber(String registrationNumber) {
        this.registrationNumber = registrationNumber;
    }

    public String getFromLocationId() {
        return fromLocationId;
    }

    public void setFromLocationId(String fromLocationId) {
        this.fromLocationId = fromLocationId;
    }

    public String getFromHubName() {
        return fromHubName;
    }

    public void setFromHubName(String fromHubName) {
        this.fromHubName = fromHubName;
    }

    public String getToLocationId() {
        return toLocationId;
    }

    public void setToLocationId(String toLocationId) {
        this.toLocationId = toLocationId;
    }

    public String getToHubName() {
        return toHubName;
    }

    public void setToHubName(String toHubName) {
        this.toHubName = toHubName;
    }

    public String getTransferredByAdminId() {
        return transferredByAdminId;
    }

    public void setTransferredByAdminId(String transferredByAdminId) {
        this.transferredByAdminId = transferredByAdminId;
    }

    public String getReason() {
        return reason;
    }

    public void setReason(String reason) {
        this.reason = reason;
    }

    public Instant getTransferredAt() {
        return transferredAt;
    }

    public void setTransferredAt(Instant transferredAt) {
        this.transferredAt = transferredAt;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof VehicleTransferLog other)) return false;
        return id != null && Objects.equals(id, other.id);
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}
