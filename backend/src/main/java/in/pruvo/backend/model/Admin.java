package in.pruvo.backend.model;

import jakarta.persistence.Column;
import jakarta.persistence.DiscriminatorValue;
import jakarta.persistence.Entity;
import jakarta.persistence.PrimaryKeyJoinColumn;
import jakarta.persistence.Table;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@Entity
@Table(name = "admins")
@DiscriminatorValue("ADMIN")
@PrimaryKeyJoinColumn(name = "user_id")
public class Admin extends User {

    @Size(max = 40)
    @Column(name = "employee_code", length = 40)
    private String employeeCode;

    @NotBlank
    @Size(max = 80)
    @Column(name = "department", length = 80, nullable = false)
    private String department = "Operations";

    @NotBlank
    @Size(max = 120)
    @Column(name = "hub_scope", length = 120, nullable = false)
    private String hubScope = "PAN_INDIA";

    @Column(name = "can_manage_locations", nullable = false)
    private boolean canManageLocations = true;

    public Admin() {
        super(UserRole.ADMIN);
    }

    public Admin(String fullName, String email, String phone, String passwordHash) {
        super(fullName, email, phone, passwordHash, UserRole.ADMIN);
    }

    public Admin(
            String fullName,
            String email,
            String phone,
            String passwordHash,
            String employeeCode,
            String department,
            String hubScope
    ) {
        this(fullName, email, phone, passwordHash);
        setEmployeeCode(employeeCode);
        setDepartment(department);
        setHubScope(hubScope);
    }

    @Override
    public UserRole getUserRole() {
        return UserRole.ADMIN;
    }

    @Override
    public String displayDashboard() {
        String displayName = getFullName() != null ? getFullName() : "Admin";
        return "Admin Dashboard — " + displayName
                + " | Dept: " + department
                + " | Scope: " + hubScope;
    }

    public String getEmployeeCode() {
        return employeeCode;
    }

    public void setEmployeeCode(String employeeCode) {
        if (employeeCode == null) {
            this.employeeCode = null;
            return;
        }
        String normalized = employeeCode.trim().toUpperCase();
        if (normalized.length() > 40) {
            throw new IllegalArgumentException("Employee code cannot exceed 40 characters.");
        }
        this.employeeCode = normalized.isEmpty() ? null : normalized;
    }

    public String getDepartment() {
        return department;
    }

    public void setDepartment(String department) {
        String normalized = department != null ? department.trim() : "";
        if (normalized.isEmpty() || normalized.length() > 80) {
            throw new IllegalArgumentException("Department must be a non-blank value up to 80 characters.");
        }
        this.department = normalized;
    }

    public String getHubScope() {
        return hubScope;
    }

    public void setHubScope(String hubScope) {
        String normalized = hubScope != null ? hubScope.trim() : "";
        if (normalized.isEmpty() || normalized.length() > 120) {
            throw new IllegalArgumentException("Hub scope must be a non-blank value up to 120 characters.");
        }
        this.hubScope = normalized;
    }

    public boolean isCanManageLocations() {
        return canManageLocations;
    }

    public void setCanManageLocations(boolean canManageLocations) {
        this.canManageLocations = canManageLocations;
    }
}
