package in.pruvo.backend.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.Objects;
import java.util.UUID;

@Entity
@Table(
    name = "indian_cities",
    uniqueConstraints = {
        @UniqueConstraint(name = "uq_indian_cities_state_city", columnNames = {"state_name", "city_name"})
    },
    indexes = {
        @Index(name = "idx_indian_cities_state", columnList = "state_name")
    }
)
public class IndianCity extends BaseTimestampEntity {

    @Id
    @Column(name = "id", length = 64, nullable = false, updatable = false)
    private String id;

    @NotBlank
    @Size(max = 100)
    @Column(name = "state_name", length = 100, nullable = false)
    private String stateName;

    @NotBlank
    @Size(max = 100)
    @Column(name = "city_name", length = 100, nullable = false)
    private String cityName;

    @Column(name = "is_major", nullable = false)
    private boolean major = true;

    public IndianCity() {
    }

    @PrePersist
    protected void ensureId() {
        if (this.id == null || this.id.isBlank()) {
            this.id = "city-" + UUID.randomUUID().toString().substring(0, 8);
        }
        if (this.stateName != null) {
            this.stateName = this.stateName.trim();
        }
        if (this.cityName != null) {
            this.cityName = this.cityName.trim();
        }
    }

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getStateName() {
        return stateName;
    }

    public void setStateName(String stateName) {
        this.stateName = stateName;
    }

    public String getCityName() {
        return cityName;
    }

    public void setCityName(String cityName) {
        this.cityName = cityName;
    }

    public boolean isMajor() {
        return major;
    }

    public void setMajor(boolean major) {
        this.major = major;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof IndianCity other)) return false;
        return id != null && Objects.equals(id, other.id);
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}
