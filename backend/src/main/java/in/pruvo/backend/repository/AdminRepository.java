package in.pruvo.backend.repository;

import in.pruvo.backend.model.Admin;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface AdminRepository extends JpaRepository<Admin, String> {

    Optional<Admin> findByEmailIgnoreCase(String email);

    Optional<Admin> findByEmployeeCodeIgnoreCase(String employeeCode);

    long countByDepartmentIgnoreCase(String department);
}
