package in.pruvo.backend.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.Objects;

@Entity
@Table(name = "indian_states")
public class IndianState extends BaseTimestampEntity {

    @Id
    @NotBlank
    @Size(max = 10)
    @Column(name = "code", length = 10, nullable = false, updatable = false)
    private String code;

    @NotBlank
    @Size(max = 100)
    @Column(name = "name", length = 100, nullable = false, unique = true)
    private String name;

    @Column(name = "is_union_territory", nullable = false)
    private boolean unionTerritory = false;

    public IndianState() {
    }

    public String getCode() {
        return code;
    }

    public void setCode(String code) {
        this.code = code;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public boolean isUnionTerritory() {
        return unionTerritory;
    }

    public void setUnionTerritory(boolean unionTerritory) {
        this.unionTerritory = unionTerritory;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof IndianState other)) return false;
        return code != null && Objects.equals(code, other.code);
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}
