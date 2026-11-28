package in.pruvo.backend.model;

import jakarta.persistence.Column;
import jakarta.persistence.DiscriminatorValue;
import jakarta.persistence.Entity;
import jakarta.persistence.PrimaryKeyJoinColumn;
import jakarta.persistence.Table;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@Entity
@Table(name = "customers")
@DiscriminatorValue("CUSTOMER")
@PrimaryKeyJoinColumn(name = "user_id")
public class Customer extends User {

    @Size(max = 40)
    @Column(name = "driving_licence_number", length = 40)
    private String drivingLicenceNumber;

    @NotBlank
    @Size(max = 24)
    @Column(name = "kyc_status", length = 24, nullable = false)
    private String kycStatus = "PENDING";

    @Min(0)
    @Column(name = "loyalty_points", nullable = false)
    private int loyaltyPoints = 0;

    @Size(max = 100)
    @Column(name = "preferred_city", length = 100)
    private String preferredCity;

    public Customer() {
        super(UserRole.CUSTOMER);
    }

    public Customer(String fullName, String email, String phone, String passwordHash) {
        super(fullName, email, phone, passwordHash, UserRole.CUSTOMER);
    }

    public Customer(
            String fullName,
            String email,
            String phone,
            String passwordHash,
            String drivingLicenceNumber,
            String preferredCity
    ) {
        this(fullName, email, phone, passwordHash);
        setDrivingLicenceNumber(drivingLicenceNumber);
        setPreferredCity(preferredCity);
    }

    @Override
    public UserRole getUserRole() {
        return UserRole.CUSTOMER;
    }

    @Override
    public String displayDashboard() {
        String displayName = getFullName() != null ? getFullName() : "Customer";
        return "Customer Dashboard — " + displayName
                + " | KYC: " + kycStatus
                + " | Loyalty Points: " + loyaltyPoints;
    }

    public String getDrivingLicenceNumber() {
        return drivingLicenceNumber;
    }

    public void setDrivingLicenceNumber(String drivingLicenceNumber) {
        if (drivingLicenceNumber == null) {
            this.drivingLicenceNumber = null;
            return;
        }
        String normalized = drivingLicenceNumber.trim().toUpperCase();
        if (normalized.isEmpty()) {
            this.drivingLicenceNumber = null;
            return;
        }
        if (normalized.length() > 40) {
            throw new IllegalArgumentException("Driving licence number cannot exceed 40 characters.");
        }
        this.drivingLicenceNumber = normalized;
    }

    public String getKycStatus() {
        return kycStatus;
    }

    public void setKycStatus(String kycStatus) {
        String normalized = kycStatus != null ? kycStatus.trim().toUpperCase() : "";
        if (normalized.isEmpty() || normalized.length() > 24) {
            throw new IllegalArgumentException("KYC status must be a non-blank value up to 24 characters.");
        }
        this.kycStatus = normalized;
    }

    public int getLoyaltyPoints() {
        return loyaltyPoints;
    }

    public void setLoyaltyPoints(int loyaltyPoints) {
        if (loyaltyPoints < 0) {
            throw new IllegalArgumentException("Loyalty points cannot be negative.");
        }
        this.loyaltyPoints = loyaltyPoints;
    }

    public void addLoyaltyPoints(int points) {
        if (points <= 0) {
            throw new IllegalArgumentException("Points to add must be greater than zero.");
        }
        this.loyaltyPoints += points;
    }

    public void redeemLoyaltyPoints(int points) {
        if (points <= 0) {
            throw new IllegalArgumentException("Points to redeem must be greater than zero.");
        }
        if (points > this.loyaltyPoints) {
            throw new IllegalArgumentException("Insufficient loyalty points balance.");
        }
        this.loyaltyPoints -= points;
    }

    public String getPreferredCity() {
        return preferredCity;
    }

    public void setPreferredCity(String preferredCity) {
        if (preferredCity == null) {
            this.preferredCity = null;
            return;
        }
        String trimmed = preferredCity.trim();
        if (trimmed.length() > 100) {
            throw new IllegalArgumentException("Preferred city cannot exceed 100 characters.");
        }
        this.preferredCity = trimmed.isEmpty() ? null : trimmed;
    }
}
