package in.pruvo.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

@Entity
@Table(
    name = "vehicles",
    indexes = {
        @Index(name = "idx_vehicles_category", columnList = "category_slug"),
        @Index(name = "idx_vehicles_location", columnList = "location_id"),
        @Index(name = "idx_vehicles_status", columnList = "status")
    }
)
public class Vehicle extends BaseTimestampEntity {

    @Id
    @Column(name = "id", length = 64, nullable = false, updatable = false)
    private String id;

    @NotBlank
    @Size(max = 160)
    @Column(name = "name", length = 160, nullable = false)
    private String name;

    @NotBlank
    @Size(max = 100)
    @Column(name = "brand", length = 100, nullable = false)
    private String brand;

    @NotBlank
    @Size(max = 100)
    @Column(name = "model", length = 100, nullable = false)
    private String model;

    @Size(max = 120)
    @Column(name = "variant", length = 120)
    private String variant;

    @NotNull
    @Min(1990)
    @Column(name = "year", nullable = false)
    private Integer year;

    @NotBlank
    @Size(max = 64)
    @Column(name = "category_slug", length = 64, nullable = false)
    private String categorySlug;

    @NotNull
    @Column(name = "fuel_type", length = 32, nullable = false)
    private FuelType fuelType;

    @NotNull
    @Column(name = "transmission", length = 32, nullable = false)
    private TransmissionType transmission;

    @NotNull
    @Min(1)
    @Column(name = "seating_capacity", nullable = false)
    private Integer seatingCapacity;

    @Size(max = 32)
    @Column(name = "luggage_capacity", length = 32)
    private String luggageCapacity;

    @NotNull
    @DecimalMin(value = "0.0", inclusive = false)
    @Column(name = "price_per_day", precision = 12, scale = 2, nullable = false)
    private BigDecimal pricePerDay;

    @NotNull
    @DecimalMin(value = "0.0")
    @Column(name = "security_deposit", precision = 12, scale = 2, nullable = false)
    private BigDecimal securityDeposit;

    @NotBlank
    @Size(max = 64)
    @Column(name = "location_id", length = 64, nullable = false)
    private String locationId;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "location_id", insertable = false, updatable = false)
    private PickupLocation homeLocation;

    @JsonIgnore
    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(
        name = "vehicle_locations",
        joinColumns = @JoinColumn(name = "vehicle_id"),
        inverseJoinColumns = @JoinColumn(name = "location_id")
    )
    private Set<PickupLocation> supportedLocations = new LinkedHashSet<>();

    @NotNull
    @Column(name = "status", length = 32, nullable = false)
    private VehicleStatus status = VehicleStatus.AVAILABLE;

    @NotBlank
    @Size(max = 32)
    @Column(name = "registration_number", length = 32, nullable = false, unique = true)
    private String registrationNumber;

    @NotBlank
    @Size(max = 64)
    @Column(name = "mileage_kmpl_or_range", length = 64, nullable = false)
    private String mileageKmplOrRange;

    @Size(max = 32)
    @Column(name = "next_service_due", length = 32)
    private String nextServiceDue;

    @Size(max = 32)
    @Column(name = "insurance_expiry", length = 32)
    private String insuranceExpiry;

    @Size(max = 32)
    @Column(name = "registration_expiry", length = 32)
    private String registrationExpiry;

    @Size(max = 32)
    @Column(name = "pollution_cert_expiry", length = 32)
    private String pollutionCertExpiry;

    @NotBlank
    @Column(name = "description", nullable = false, columnDefinition = "TEXT")
    private String description;

    @NotBlank
    @Column(name = "specs_json", nullable = false, columnDefinition = "TEXT")
    private String specsJson = "{}";

    @NotBlank
    @Column(name = "images_json", nullable = false, columnDefinition = "TEXT")
    private String imagesJson = "[]";

    @JsonProperty("isFeatured")
    @Column(name = "is_featured", nullable = false)
    private boolean isFeatured = false;

    @JsonProperty("isDemo")
    @Column(name = "is_demo", nullable = false)
    private boolean isDemo = false;

    @JsonIgnore
    @OneToMany(mappedBy = "vehicle", fetch = FetchType.LAZY)
    @OrderBy("pickupAt DESC")
    private List<Booking> bookings = new ArrayList<>();

    public Vehicle() {
    }

    @PrePersist
    protected void ensureVehicleId() {
        if (this.id == null || this.id.isBlank()) {
            this.id = "veh-" + UUID.randomUUID();
        }
        if (this.registrationNumber != null) {
            this.registrationNumber = this.registrationNumber.trim().toUpperCase();
        }
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getBrand() {
        return brand;
    }

    public void setBrand(String brand) {
        this.brand = brand;
    }

    public String getModel() {
        return model;
    }

    public void setModel(String model) {
        this.model = model;
    }

    public String getVariant() {
        return variant;
    }

    public void setVariant(String variant) {
        this.variant = variant;
    }

    public Integer getYear() {
        return year;
    }

    public void setYear(Integer year) {
        this.year = year;
    }

    public String getCategorySlug() {
        return categorySlug;
    }

    public void setCategorySlug(String categorySlug) {
        this.categorySlug = categorySlug;
    }

    public FuelType getFuelType() {
        return fuelType;
    }

    public void setFuelType(FuelType fuelType) {
        this.fuelType = fuelType;
    }

    public TransmissionType getTransmission() {
        return transmission;
    }

    public void setTransmission(TransmissionType transmission) {
        this.transmission = transmission;
    }

    public Integer getSeatingCapacity() {
        return seatingCapacity;
    }

    public void setSeatingCapacity(Integer seatingCapacity) {
        this.seatingCapacity = seatingCapacity;
    }

    public String getLuggageCapacity() {
        return luggageCapacity;
    }

    public void setLuggageCapacity(String luggageCapacity) {
        this.luggageCapacity = luggageCapacity;
    }

    public BigDecimal getPricePerDay() {
        return pricePerDay;
    }

    public void setPricePerDay(BigDecimal pricePerDay) {
        this.pricePerDay = pricePerDay;
    }

    public BigDecimal getSecurityDeposit() {
        return securityDeposit;
    }

    public void setSecurityDeposit(BigDecimal securityDeposit) {
        this.securityDeposit = securityDeposit;
    }

    public String getLocationId() {
        return locationId;
    }

    public void setLocationId(String locationId) {
        this.locationId = locationId;
    }

    public PickupLocation getHomeLocation() {
        return homeLocation;
    }

    public void setHomeLocation(PickupLocation homeLocation) {
        this.homeLocation = homeLocation;
        if (homeLocation != null && homeLocation.getLocationId() != null) {
            this.locationId = homeLocation.getLocationId();
        }
    }

    public Set<PickupLocation> getSupportedLocations() {
        return supportedLocations;
    }

    public void setSupportedLocations(Set<PickupLocation> supportedLocations) {
        this.supportedLocations = supportedLocations != null ? supportedLocations : new LinkedHashSet<>();
    }

    public VehicleStatus getStatus() {
        return status;
    }

    public void setStatus(VehicleStatus status) {
        this.status = status;
    }

    public String getRegistrationNumber() {
        return registrationNumber;
    }

    public void setRegistrationNumber(String registrationNumber) {
        this.registrationNumber = registrationNumber != null ? registrationNumber.trim().toUpperCase() : null;
    }

    public String getMileageKmplOrRange() {
        return mileageKmplOrRange;
    }

    public void setMileageKmplOrRange(String mileageKmplOrRange) {
        this.mileageKmplOrRange = mileageKmplOrRange;
    }

    public String getNextServiceDue() {
        return nextServiceDue;
    }

    public void setNextServiceDue(String nextServiceDue) {
        this.nextServiceDue = nextServiceDue;
    }

    public String getInsuranceExpiry() {
        return insuranceExpiry;
    }

    public void setInsuranceExpiry(String insuranceExpiry) {
        this.insuranceExpiry = insuranceExpiry;
    }

    public String getRegistrationExpiry() {
        return registrationExpiry;
    }

    public void setRegistrationExpiry(String registrationExpiry) {
        this.registrationExpiry = registrationExpiry;
    }

    public String getPollutionCertExpiry() {
        return pollutionCertExpiry;
    }

    public void setPollutionCertExpiry(String pollutionCertExpiry) {
        this.pollutionCertExpiry = pollutionCertExpiry;
    }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public String getSpecsJson() {
        return specsJson;
    }

    public void setSpecsJson(String specsJson) {
        this.specsJson = specsJson;
    }

    public String getImagesJson() {
        return imagesJson;
    }

    public void setImagesJson(String imagesJson) {
        this.imagesJson = imagesJson;
    }

    @JsonProperty("isFeatured")
    public boolean isFeatured() {
        return isFeatured;
    }

    public void setFeatured(boolean featured) {
        this.isFeatured = featured;
    }

    @JsonProperty("isDemo")
    public boolean isDemo() {
        return isDemo;
    }

    public void setDemo(boolean demo) {
        this.isDemo = demo;
    }

    public List<Booking> getBookings() {
        return bookings;
    }

    public void setBookings(List<Booking> bookings) {
        this.bookings = bookings != null ? bookings : new ArrayList<>();
    }

    public void addBooking(Booking booking) {
        if (booking == null) {
            return;
        }
        if (!this.bookings.contains(booking)) {
            this.bookings.add(booking);
        }
        if (booking.getVehicle() != this) {
            booking.setVehicle(this);
        }
    }

    public void removeBooking(Booking booking) {
        if (booking == null) {
            return;
        }
        this.bookings.remove(booking);
        if (booking.getVehicle() == this) {
            booking.setVehicle(null);
        }
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof Vehicle other)) return false;
        return id != null && Objects.equals(id, other.id);
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}
