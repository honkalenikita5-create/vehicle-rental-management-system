package in.pruvo.backend.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.Column;
import jakarta.persistence.DiscriminatorColumn;
import jakarta.persistence.DiscriminatorType;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Inheritance;
import jakarta.persistence.InheritanceType;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

@Entity
@Table(
    name = "users",
    indexes = {
        @Index(name = "idx_users_role", columnList = "role")
    }
)
@Inheritance(strategy = InheritanceType.JOINED)
@DiscriminatorColumn(name = "role", discriminatorType = DiscriminatorType.STRING, length = 20)
public abstract class User extends BaseTimestampEntity {

    @Id
    @Column(name = "id", length = 64, nullable = false, updatable = false)
    private String id;

    @NotBlank
    @Size(min = 2, max = 160)
    @Column(name = "full_name", length = 160, nullable = false)
    private String fullName;

    @NotBlank
    @Email
    @Size(max = 255)
    @Column(name = "email", length = 255, nullable = false, unique = true)
    private String email;

    @NotBlank
    @Size(min = 7, max = 32)
    @Column(name = "phone", length = 32, nullable = false)
    private String phone;

    @JsonIgnore
    @NotBlank
    @Column(name = "password_hash", length = 255, nullable = false)
    private String passwordHash;

    @NotNull
    @Enumerated(EnumType.STRING)
    @Column(name = "role", length = 20, nullable = false, insertable = false, updatable = false)
    private UserRole role;

    @JsonProperty("isActive")
    @Column(name = "is_active", nullable = false)
    private boolean isActive = true;

    @JsonIgnore
    @OneToMany(mappedBy = "customer", fetch = FetchType.LAZY)
    @OrderBy("createdAt DESC")
    private List<Booking> bookings = new ArrayList<>();

    protected User() {
        this.role = getUserRole();
    }

    protected User(UserRole role) {
        this.role = Objects.requireNonNull(role, "User role must not be null.");
    }

    protected User(String fullName, String email, String phone, String passwordHash, UserRole role) {
        this(role);
        setFullName(fullName);
        setEmail(email);
        setPhone(phone);
        setPasswordHash(passwordHash);
        this.isActive = true;
    }

    public abstract UserRole getUserRole();

    public abstract String displayDashboard();

    @PrePersist
    protected void ensureUserId() {
        if (this.id == null || this.id.isBlank()) {
            this.id = "usr-" + UUID.randomUUID();
        }
        if (this.email != null) {
            this.email = this.email.trim().toLowerCase();
        }
        if (this.role == null) {
            this.role = getUserRole();
        }
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        if (id != null && id.isBlank()) {
            throw new IllegalArgumentException("User id cannot be blank.");
        }
        this.id = id != null ? id.trim() : null;
    }

    public String getFullName() {
        return fullName;
    }

    public void setFullName(String fullName) {
        String normalized = fullName != null ? fullName.trim() : "";
        if (normalized.length() < 2 || normalized.length() > 160) {
            throw new IllegalArgumentException("Full name must be between 2 and 160 characters.");
        }
        this.fullName = normalized;
    }

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        String normalized = email != null ? email.trim().toLowerCase() : "";
        if (normalized.isEmpty() || !normalized.contains("@") || normalized.length() > 255) {
            throw new IllegalArgumentException("A valid email address is required.");
        }
        this.email = normalized;
    }

    public String getPhone() {
        return phone;
    }

    public void setPhone(String phone) {
        String normalized = phone != null ? phone.trim() : "";
        if (normalized.length() < 7 || normalized.length() > 32) {
            throw new IllegalArgumentException("Phone number must be between 7 and 32 characters.");
        }
        this.phone = normalized;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    public void setPasswordHash(String passwordHash) {
        if (passwordHash == null || passwordHash.isBlank()) {
            throw new IllegalArgumentException("Password hash cannot be blank.");
        }
        this.passwordHash = passwordHash;
    }

    public UserRole getRole() {
        return role != null ? role : getUserRole();
    }

    public void setRole(UserRole role) {
        UserRole expected = getUserRole();
        if (role == null || role != expected) {
            throw new IllegalArgumentException("Role mismatch for " + getClass().getSimpleName() + ": expected " + expected);
        }
        this.role = role;
    }

    @JsonProperty("isActive")
    public boolean isActive() {
        return isActive;
    }

    public void setActive(boolean active) {
        this.isActive = active;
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
        if (booking.getCustomer() != this) {
            booking.setCustomer(this);
        }
    }

    public void removeBooking(Booking booking) {
        if (booking == null) {
            return;
        }
        this.bookings.remove(booking);
        if (booking.getCustomer() == this) {
            booking.setCustomer(null);
        }
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof User other)) return false;
        return id != null && Objects.equals(id, other.id);
    }

    @Override
    public int hashCode() {
        return User.class.hashCode();
    }
}
