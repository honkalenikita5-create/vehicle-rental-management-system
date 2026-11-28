package in.pruvo.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import in.pruvo.backend.common.InvalidHubException;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.DayOfWeek;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

@Entity
@Table(
    name = "pickup_locations",
    indexes = {
        @Index(name = "idx_pickup_locations_state_city_active", columnList = "state, city, is_active"),
        @Index(name = "idx_pickup_locations_pin_code", columnList = "pin_code"),
        @Index(name = "idx_pickup_locations_hub_code", columnList = "hub_code")
    }
)
public class PickupLocation extends BaseEntity {

    public static final String DEFAULT_CATEGORIES = "cars,suvs,electric,luxury,bikes,scooters,vans";
    public static final String DEFAULT_OPENING_TIME = "06:00";
    public static final String DEFAULT_CLOSING_TIME = "23:00";
    public static final String DEFAULT_OPERATING_DAYS = "Mon – Sun";
    private static final String HH_MM_PATTERN = "^([01]\\d|2[0-3]):[0-5]\\d$";
    private static final ZoneId INDIA_ZONE = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter DISPLAY_12H_FORMATTER =
            DateTimeFormatter.ofPattern("hh:mm a", Locale.ENGLISH);

    @Id
    @Column(name = "location_id", length = 64, nullable = false, updatable = false)
    private String locationId;

    @NotBlank
    @Size(max = 32)
    @Column(name = "hub_code", length = 32, nullable = false, unique = true)
    private String hubCode;

    @NotBlank
    @Size(max = 100)
    @Column(name = "state", length = 100, nullable = false)
    private String state;

    @NotBlank
    @Size(max = 100)
    @Column(name = "city", length = 100, nullable = false)
    private String city;

    @NotBlank
    @Size(max = 100)
    @Column(name = "district", length = 100, nullable = false)
    private String district;

    @NotBlank
    @Size(max = 160)
    @Column(name = "branch_name", length = 160, nullable = false)
    private String branchName;

    @NotBlank
    @Size(max = 500)
    @Column(name = "complete_address", length = 500, nullable = false)
    private String completeAddress;

    @NotBlank
    @Pattern(regexp = "^[1-9][0-9]{5}$", message = "PIN code must be a valid 6-digit Indian postal code.")
    @Size(max = 10)
    @Column(name = "pin_code", length = 10, nullable = false)
    private String pinCode;

    @NotBlank
    @Size(max = 32)
    @Column(name = "contact_number", length = 32, nullable = false)
    private String contactNumber;

    @Column(name = "latitude")
    private Double latitude;

    @Column(name = "longitude")
    private Double longitude;

    @NotBlank
    @Pattern(regexp = HH_MM_PATTERN, message = "Opening time must use 24-hour HH:mm format.")
    @Size(max = 16)
    @Column(name = "opening_time", length = 16, nullable = false)
    private String openingTime = DEFAULT_OPENING_TIME;

    @NotBlank
    @Pattern(regexp = HH_MM_PATTERN, message = "Closing time must use 24-hour HH:mm format.")
    @Size(max = 16)
    @Column(name = "closing_time", length = 16, nullable = false)
    private String closingTime = DEFAULT_CLOSING_TIME;

    @NotBlank
    @Size(max = 64)
    @Column(name = "operating_days", length = 64, nullable = false)
    private String operatingDays = DEFAULT_OPERATING_DAYS;

    @Size(max = 120)
    @Column(name = "business_hours", length = 120, nullable = false)
    private String businessHours = "06:00 AM – 11:00 PM Daily (Mon – Sun)";

    @NotBlank
    @Size(max = 255)
    @Column(name = "available_vehicle_categories", length = 255, nullable = false)
    private String availableVehicleCategories = DEFAULT_CATEGORIES;

    @Column(name = "is_active", nullable = false)
    private boolean isActive = true;

    @JsonProperty("isDemo")
    @Column(name = "is_demo", nullable = false)
    private boolean isDemo = false;

    @Column(name = "is_archived", nullable = false)
    private boolean isArchived = false;

    @JsonIgnore
    @ManyToMany(mappedBy = "supportedLocations", fetch = FetchType.LAZY)
    private Set<Vehicle> vehicles = new LinkedHashSet<>();

    public PickupLocation() {
    }

    @PrePersist
    protected void ensureHubDefaults() {
        if (this.locationId == null || this.locationId.isBlank()) {
            this.locationId = "loc-" + UUID.randomUUID().toString().substring(0, 8);
        }
        if (this.state != null) {
            this.state = this.state.trim();
        }
        if (this.city != null) {
            this.city = this.city.trim();
        }
        if (this.district == null || this.district.isBlank()) {
            this.district = this.city != null && !this.city.isBlank() ? this.city : "Central";
        } else {
            this.district = this.district.trim();
        }
        if (this.branchName != null) {
            this.branchName = this.branchName.trim();
        }
        if (this.completeAddress != null) {
            this.completeAddress = this.completeAddress.trim();
        }
        if (this.pinCode != null) {
            this.pinCode = this.pinCode.trim();
        }
        if (this.contactNumber != null) {
            this.contactNumber = this.contactNumber.trim();
        }
        if (this.availableVehicleCategories == null || this.availableVehicleCategories.isBlank()) {
            this.availableVehicleCategories = DEFAULT_CATEGORIES;
        } else {
            this.availableVehicleCategories = this.availableVehicleCategories.trim();
        }
        if (this.hubCode == null || this.hubCode.isBlank()) {
            this.hubCode = buildGeneratedHubCode(this.city, this.locationId);
        } else {
            this.hubCode = this.hubCode.trim().toUpperCase(Locale.ROOT);
        }
        syncBusinessHoursDefaults();
    }

    @PreUpdate
    protected void syncBusinessHoursDefaults() {
        if (this.openingTime == null || this.openingTime.isBlank()) {
            this.openingTime = DEFAULT_OPENING_TIME;
        } else {
            this.openingTime = this.openingTime.trim();
        }
        if (this.closingTime == null || this.closingTime.isBlank()) {
            this.closingTime = DEFAULT_CLOSING_TIME;
        } else {
            this.closingTime = this.closingTime.trim();
        }
        if (this.operatingDays == null || this.operatingDays.isBlank() || "Daily".equalsIgnoreCase(this.operatingDays.trim())) {
            this.operatingDays = DEFAULT_OPERATING_DAYS;
        } else {
            this.operatingDays = this.operatingDays.trim();
        }
        if (this.businessHours == null || this.businessHours.isBlank()) {
            this.businessHours = formatBusinessHours();
        } else {
            this.businessHours = this.businessHours.trim();
        }
    }

    private static String buildGeneratedHubCode(String city, String locationId) {
        String cityPrefix = (city == null ? "HUB" : city.replaceAll("[^A-Za-z]", "").toUpperCase(Locale.ROOT));
        if (cityPrefix.length() > 3) {
            cityPrefix = cityPrefix.substring(0, 3);
        } else if (cityPrefix.isEmpty()) {
            cityPrefix = "HUB";
        }
        String suffix = (locationId == null ? UUID.randomUUID().toString() : locationId.replaceAll("[^A-Za-z0-9]", ""))
                .toUpperCase(Locale.ROOT);
        if (suffix.length() > 6) {
            suffix = suffix.substring(suffix.length() - 6);
        }
        return "PRV-" + cityPrefix + "-" + suffix;
    }

    @Override
    public String getId() {
        return locationId;
    }

    @Override
    public void setId(String id) {
        this.locationId = id;
    }

    public String getLocationId() {
        return locationId;
    }

    public void setLocationId(String locationId) {
        this.locationId = locationId;
    }

    public String getHubCode() {
        return hubCode;
    }

    public void setHubCode(String hubCode) {
        if (hubCode == null || hubCode.isBlank()) {
            this.hubCode = null;
            return;
        }
        String normalized = hubCode.trim().toUpperCase(Locale.ROOT);
        if (normalized.length() < 3 || normalized.length() > 32) {
            throw new InvalidHubException("Hub code must be between 3 and 32 characters.");
        }
        this.hubCode = normalized;
    }

    public String getState() {
        return state;
    }

    public void setState(String state) {
        this.state = state != null ? state.trim() : null;
    }

    public String getCity() {
        return city;
    }

    public void setCity(String city) {
        this.city = city != null ? city.trim() : null;
    }

    public String getDistrict() {
        return district;
    }

    public void setDistrict(String district) {
        this.district = district != null && !district.isBlank() ? district.trim() : null;
    }

    public String getBranchName() {
        return branchName;
    }

    public void setBranchName(String branchName) {
        this.branchName = branchName != null ? branchName.trim() : null;
    }

    public String getHubName() {
        return branchName;
    }

    public void setHubName(String hubName) {
        setBranchName(hubName);
    }

    public String getCompleteAddress() {
        return completeAddress;
    }

    public void setCompleteAddress(String completeAddress) {
        this.completeAddress = completeAddress != null ? completeAddress.trim() : null;
    }

    public String getPinCode() {
        return pinCode;
    }

    public void setPinCode(String pinCode) {
        if (pinCode != null && !pinCode.isBlank() && !pinCode.trim().matches("^[1-9][0-9]{5}$")) {
            throw new InvalidHubException("PIN code must be a valid 6-digit Indian postal code.");
        }
        this.pinCode = pinCode != null ? pinCode.trim() : null;
    }

    public String getPincode() {
        return pinCode;
    }

    public void setPincode(String pincode) {
        setPinCode(pincode);
    }

    public String getContactNumber() {
        return contactNumber;
    }

    public void setContactNumber(String contactNumber) {
        this.contactNumber = contactNumber != null ? contactNumber.trim() : null;
    }

    public Double getLatitude() {
        return latitude;
    }

    public void setLatitude(Double latitude) {
        if (latitude != null && (!Double.isFinite(latitude) || latitude < -90.0 || latitude > 90.0)) {
            throw new InvalidHubException("Latitude must be between -90 and 90.");
        }
        this.latitude = latitude;
    }

    public Double getLongitude() {
        return longitude;
    }

    public void setLongitude(Double longitude) {
        if (longitude != null && (!Double.isFinite(longitude) || longitude < -180.0 || longitude > 180.0)) {
            throw new InvalidHubException("Longitude must be between -180 and 180.");
        }
        this.longitude = longitude;
    }

    public String getOpeningTime() {
        return openingTime;
    }

    public void setOpeningTime(String openingTime) {
        if (openingTime == null || openingTime.isBlank()) {
            this.openingTime = DEFAULT_OPENING_TIME;
            return;
        }
        String trimmed = openingTime.trim();
        if (!trimmed.matches(HH_MM_PATTERN)) {
            throw new InvalidHubException("Opening time must use 24-hour HH:mm format.");
        }
        this.openingTime = trimmed;
    }

    public String getClosingTime() {
        return closingTime;
    }

    public void setClosingTime(String closingTime) {
        if (closingTime == null || closingTime.isBlank()) {
            this.closingTime = DEFAULT_CLOSING_TIME;
            return;
        }
        String trimmed = closingTime.trim();
        if (!trimmed.matches(HH_MM_PATTERN)) {
            throw new InvalidHubException("Closing time must use 24-hour HH:mm format.");
        }
        this.closingTime = trimmed;
    }

    public String getOperatingDays() {
        return operatingDays != null && !operatingDays.isBlank() ? operatingDays : DEFAULT_OPERATING_DAYS;
    }

    public void setOperatingDays(String operatingDays) {
        if (operatingDays == null || operatingDays.isBlank() || "Daily".equalsIgnoreCase(operatingDays.trim())) {
            this.operatingDays = DEFAULT_OPERATING_DAYS;
        } else {
            this.operatingDays = operatingDays.trim();
        }
    }

    public String getBusinessHours() {
        return businessHours != null && !businessHours.isBlank() ? businessHours : formatBusinessHours();
    }

    public void setBusinessHours(String businessHours) {
        this.businessHours = businessHours != null && !businessHours.isBlank()
                ? businessHours.trim()
                : formatBusinessHours();
    }

    public String formatBusinessHours() {
        String openLabel = formatTime12Hour(this.openingTime, DEFAULT_OPENING_TIME);
        String closeLabel = formatTime12Hour(this.closingTime, DEFAULT_CLOSING_TIME);
        String days = getOperatingDays();
        if (DEFAULT_OPERATING_DAYS.equals(days)) {
            return openLabel + " – " + closeLabel + " Daily (" + days + ")";
        }
        return openLabel + " – " + closeLabel + " (" + days + ")";
    }

    public boolean isOperationalNow() {
        if (!isActive || isArchived) {
            return false;
        }
        ZonedDateTime istNow = ZonedDateTime.now(INDIA_ZONE);
        return isOperationalAt(istNow.toLocalTime(), istNow.getDayOfWeek());
    }

    public boolean isOperationalAt(LocalTime localTime, DayOfWeek dayOfWeek) {
        if (!isActive || isArchived || localTime == null || dayOfWeek == null) {
            return false;
        }
        String days = getOperatingDays().toLowerCase(Locale.ROOT);
        if (days.contains("mon – sat") || days.contains("mon - sat")) {
            if (dayOfWeek == DayOfWeek.SUNDAY) {
                return false;
            }
        } else if (days.contains("mon – fri") || days.contains("mon - fri")) {
            if (dayOfWeek == DayOfWeek.SATURDAY || dayOfWeek == DayOfWeek.SUNDAY) {
                return false;
            }
        }
        LocalTime open = LocalTime.parse(openingTime != null && openingTime.matches(HH_MM_PATTERN)
                ? openingTime
                : DEFAULT_OPENING_TIME);
        LocalTime close = LocalTime.parse(closingTime != null && closingTime.matches(HH_MM_PATTERN)
                ? closingTime
                : DEFAULT_CLOSING_TIME);
        return !localTime.isBefore(open) && localTime.isBefore(close);
    }

    private static String formatTime12Hour(String rawTime, String fallback) {
        String candidate = rawTime != null && rawTime.matches(HH_MM_PATTERN) ? rawTime : fallback;
        return LocalTime.parse(candidate).format(DISPLAY_12H_FORMATTER).toUpperCase(Locale.ENGLISH);
    }

    public String getAvailableVehicleCategories() {
        return availableVehicleCategories;
    }

    public void setAvailableVehicleCategories(String availableVehicleCategories) {
        this.availableVehicleCategories =
                availableVehicleCategories != null && !availableVehicleCategories.isBlank()
                        ? availableVehicleCategories.trim()
                        : DEFAULT_CATEGORIES;
    }

    public boolean isActive() {
        return isActive;
    }

    public void setActive(boolean active) {
        isActive = active;
    }

    @JsonProperty("isDemo")
    public boolean isDemo() {
        return isDemo;
    }

    public void setDemo(boolean demo) {
        isDemo = demo;
    }

    public boolean isArchived() {
        return isArchived;
    }

    public void setArchived(boolean archived) {
        isArchived = archived;
    }

    public Set<Vehicle> getVehicles() {
        return vehicles;
    }

    public void setVehicles(Set<Vehicle> vehicles) {
        this.vehicles = vehicles != null ? vehicles : new LinkedHashSet<>();
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof PickupLocation other)) return false;
        return locationId != null && Objects.equals(locationId, other.locationId);
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}
