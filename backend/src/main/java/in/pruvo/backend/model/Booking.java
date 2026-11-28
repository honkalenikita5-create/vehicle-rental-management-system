package in.pruvo.backend.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(
    name = "bookings",
    indexes = {
        @Index(name = "idx_bookings_customer", columnList = "customer_id"),
        @Index(name = "idx_bookings_vehicle_dates", columnList = "vehicle_id, pickup_at, return_at"),
        @Index(name = "idx_bookings_status", columnList = "status")
    }
)
public class Booking extends BaseTimestampEntity {

    @Id
    @Column(name = "id", length = 64, nullable = false, updatable = false)
    private String id;

    @NotBlank
    @Size(max = 40)
    @Column(name = "booking_code", length = 40, nullable = false, unique = true)
    private String bookingCode;

    @NotNull
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "customer_id", nullable = false)
    private User customer;

    @NotNull
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "vehicle_id", nullable = false)
    private Vehicle vehicle;

    @NotBlank
    @Size(max = 64)
    @Column(name = "pickup_location_id", length = 64, nullable = false)
    private String pickupLocationId;

    @Size(max = 64)
    @Column(name = "return_location_id", length = 64)
    private String returnLocationId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "pickup_location_id", insertable = false, updatable = false)
    private PickupLocation pickupLocation;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "return_location_id", insertable = false, updatable = false)
    private PickupLocation returnLocation;

    @NotNull
    @Column(name = "pickup_at", nullable = false)
    private Instant pickupAt;

    @NotNull
    @Column(name = "return_at", nullable = false)
    private Instant returnAt;

    @NotNull
    @Min(1)
    @Column(name = "rental_days", nullable = false)
    private Integer rentalDays;

    @NotNull
    @DecimalMin(value = "0.0")
    @Column(name = "base_amount", precision = 12, scale = 2, nullable = false)
    private BigDecimal baseAmount;

    @NotNull
    @DecimalMin(value = "0.0")
    @Column(name = "security_deposit", precision = 12, scale = 2, nullable = false)
    private BigDecimal securityDeposit;

    @NotNull
    @DecimalMin(value = "0.0")
    @Column(name = "discount_amount", precision = 12, scale = 2, nullable = false)
    private BigDecimal discountAmount = BigDecimal.ZERO;

    @NotNull
    @DecimalMin(value = "0.0")
    @Column(name = "additional_charges", precision = 12, scale = 2, nullable = false)
    private BigDecimal additionalCharges = BigDecimal.ZERO;

    @NotBlank
    @Column(name = "optional_charges_json", nullable = false, columnDefinition = "TEXT")
    private String optionalChargesJson = "[]";

    @NotNull
    @DecimalMin(value = "0.0")
    @Column(name = "total_estimated_amount", precision = 12, scale = 2, nullable = false)
    private BigDecimal totalEstimatedAmount;

    @NotNull
    @Column(name = "status", length = 32, nullable = false)
    private BookingStatus status = BookingStatus.PENDING;

    @Column(name = "notes", columnDefinition = "TEXT")
    private String notes;

    @Column(name = "rejection_reason", columnDefinition = "TEXT")
    private String rejectionReason;

    @Column(name = "pickup_confirmed_at")
    private Instant pickupConfirmedAt;

    @Column(name = "customer_pickup_confirmed_at")
    private Instant customerPickupConfirmedAt;

    @Column(name = "returned_at")
    private Instant returnedAt;

    public Booking() {
    }

    @PrePersist
    protected void ensureBookingId() {
        if (this.id == null || this.id.isBlank()) {
            this.id = "bkg-" + UUID.randomUUID();
        }
        if (this.optionalChargesJson == null || this.optionalChargesJson.isBlank()) {
            this.optionalChargesJson = "[]";
        }
        if (this.discountAmount == null) {
            this.discountAmount = BigDecimal.ZERO;
        }
        if (this.additionalCharges == null) {
            this.additionalCharges = BigDecimal.ZERO;
        }
        if ((this.returnLocationId == null || this.returnLocationId.isBlank()) && this.pickupLocationId != null) {
            this.returnLocationId = this.pickupLocationId;
        }
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getBookingCode() {
        return bookingCode;
    }

    public void setBookingCode(String bookingCode) {
        this.bookingCode = bookingCode;
    }

    public User getCustomer() {
        return customer;
    }

    public void setCustomer(User customer) {
        this.customer = customer;
    }

    public Vehicle getVehicle() {
        return vehicle;
    }

    public void setVehicle(Vehicle vehicle) {
        this.vehicle = vehicle;
    }

    public String getPickupLocationId() {
        return pickupLocationId;
    }

    public void setPickupLocationId(String pickupLocationId) {
        this.pickupLocationId = pickupLocationId;
    }

    public String getReturnLocationId() {
        return returnLocationId;
    }

    public void setReturnLocationId(String returnLocationId) {
        this.returnLocationId = returnLocationId;
    }

    public PickupLocation getPickupLocation() {
        return pickupLocation;
    }

    public void setPickupLocation(PickupLocation pickupLocation) {
        this.pickupLocation = pickupLocation;
        if (pickupLocation != null && pickupLocation.getLocationId() != null) {
            this.pickupLocationId = pickupLocation.getLocationId();
        }
    }

    public PickupLocation getReturnLocation() {
        return returnLocation;
    }

    public void setReturnLocation(PickupLocation returnLocation) {
        this.returnLocation = returnLocation;
        if (returnLocation != null && returnLocation.getLocationId() != null) {
            this.returnLocationId = returnLocation.getLocationId();
        }
    }

    public Instant getPickupAt() {
        return pickupAt;
    }

    public void setPickupAt(Instant pickupAt) {
        this.pickupAt = pickupAt;
    }

    public Instant getReturnAt() {
        return returnAt;
    }

    public void setReturnAt(Instant returnAt) {
        this.returnAt = returnAt;
    }

    public Integer getRentalDays() {
        return rentalDays;
    }

    public void setRentalDays(Integer rentalDays) {
        this.rentalDays = rentalDays;
    }

    public BigDecimal getBaseAmount() {
        return baseAmount;
    }

    public void setBaseAmount(BigDecimal baseAmount) {
        this.baseAmount = baseAmount;
    }

    public BigDecimal getSecurityDeposit() {
        return securityDeposit;
    }

    public void setSecurityDeposit(BigDecimal securityDeposit) {
        this.securityDeposit = securityDeposit;
    }

    public BigDecimal getDiscountAmount() {
        return discountAmount;
    }

    public void setDiscountAmount(BigDecimal discountAmount) {
        this.discountAmount = discountAmount;
    }

    public BigDecimal getAdditionalCharges() {
        return additionalCharges;
    }

    public void setAdditionalCharges(BigDecimal additionalCharges) {
        this.additionalCharges = additionalCharges;
    }

    public String getOptionalChargesJson() {
        return optionalChargesJson;
    }

    public void setOptionalChargesJson(String optionalChargesJson) {
        this.optionalChargesJson = optionalChargesJson;
    }

    public BigDecimal getTotalEstimatedAmount() {
        return totalEstimatedAmount;
    }

    public void setTotalEstimatedAmount(BigDecimal totalEstimatedAmount) {
        this.totalEstimatedAmount = totalEstimatedAmount;
    }

    public BookingStatus getStatus() {
        return status;
    }

    public void setStatus(BookingStatus status) {
        this.status = status;
    }

    public String getNotes() {
        return notes;
    }

    public void setNotes(String notes) {
        this.notes = notes;
    }

    public String getRejectionReason() {
        return rejectionReason;
    }

    public void setRejectionReason(String rejectionReason) {
        this.rejectionReason = rejectionReason;
    }

    public Instant getPickupConfirmedAt() {
        return pickupConfirmedAt;
    }

    public void setPickupConfirmedAt(Instant pickupConfirmedAt) {
        this.pickupConfirmedAt = pickupConfirmedAt;
    }

    public Instant getCustomerPickupConfirmedAt() {
        return customerPickupConfirmedAt;
    }

    public void setCustomerPickupConfirmedAt(Instant customerPickupConfirmedAt) {
        this.customerPickupConfirmedAt = customerPickupConfirmedAt;
    }

    public Instant getReturnedAt() {
        return returnedAt;
    }

    public void setReturnedAt(Instant returnedAt) {
        this.returnedAt = returnedAt;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof Booking other)) return false;
        return id != null && Objects.equals(id, other.id);
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}
