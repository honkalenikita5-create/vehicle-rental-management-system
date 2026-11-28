package in.pruvo.backend.repository;

import in.pruvo.backend.model.IndianCity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface IndianCityRepository extends JpaRepository<IndianCity, String> {

    List<IndianCity> findAllByOrderByStateNameAscCityNameAsc();

    List<IndianCity> findByStateNameIgnoreCaseOrderByCityNameAsc(String stateName);

    Optional<IndianCity> findByStateNameIgnoreCaseAndCityNameIgnoreCase(String stateName, String cityName);

    @Query("""
        SELECT c FROM IndianCity c
        WHERE LOWER(c.cityName) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(c.stateName) LIKE LOWER(CONCAT('%', :keyword, '%'))
        ORDER BY c.stateName ASC, c.cityName ASC
        """)
    List<IndianCity> searchByKeyword(@Param("keyword") String keyword);
}
