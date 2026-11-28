package in.pruvo.backend.repository;

import in.pruvo.backend.model.IndianState;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface IndianStateRepository extends JpaRepository<IndianState, String> {

    List<IndianState> findAllByOrderByNameAsc();

    Optional<IndianState> findByNameIgnoreCase(String name);

    Optional<IndianState> findByCodeIgnoreCase(String code);
}
