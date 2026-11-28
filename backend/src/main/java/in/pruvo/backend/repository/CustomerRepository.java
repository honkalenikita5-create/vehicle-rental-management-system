package in.pruvo.backend.repository;

import in.pruvo.backend.model.Customer;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CustomerRepository extends JpaRepository<Customer, String> {

    Optional<Customer> findByEmailIgnoreCase(String email);

    boolean existsByEmailIgnoreCase(String email);

    List<Customer> findByKycStatusIgnoreCase(String kycStatus);

    List<Customer> findByLoyaltyPointsGreaterThanEqualOrderByLoyaltyPointsDesc(int minPoints);
}
