package in.pruvo.backend.repository;

import in.pruvo.backend.model.PickupLocation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface PickupLocationRepository extends JpaRepository<PickupLocation, String> {

    Optional<PickupLocation> findByLocationId(String locationId);

    Optional<PickupLocation> findByHubCodeIgnoreCase(String hubCode);

    @Query("""
        SELECT p FROM PickupLocation p
        WHERE p.locationId = :locationId
          AND p.isActive = true
          AND p.isArchived = false
        """)
    Optional<PickupLocation> findActiveByLocationId(@Param("locationId") String locationId);

    @Query("""
        SELECT DISTINCT p.state FROM PickupLocation p
        WHERE p.isActive = true
          AND p.isArchived = false
        ORDER BY p.state ASC
        """)
    List<String> findDistinctActiveStates();

    @Query("""
        SELECT DISTINCT p.city FROM PickupLocation p
        WHERE p.isActive = true
          AND p.isArchived = false
          AND LOWER(p.state) = LOWER(:state)
        ORDER BY p.city ASC
        """)
    List<String> findDistinctActiveCitiesByState(@Param("state") String state);

    @Query("""
        SELECT p FROM PickupLocation p
        WHERE p.isActive = true
          AND p.isArchived = false
          AND LOWER(p.state) = LOWER(:state)
        ORDER BY p.city ASC, p.branchName ASC
        """)
    List<PickupLocation> findActiveByState(@Param("state") String state);

    @Query("""
        SELECT p FROM PickupLocation p
        WHERE p.isActive = true
          AND p.isArchived = false
          AND LOWER(p.city) = LOWER(:city)
        ORDER BY p.state ASC, p.branchName ASC
        """)
    List<PickupLocation> findActiveByCity(@Param("city") String city);

    @Query("""
        SELECT p FROM PickupLocation p
        WHERE p.isActive = true
          AND p.isArchived = false
          AND LOWER(p.state) = LOWER(:state)
          AND LOWER(p.city) = LOWER(:city)
        ORDER BY p.branchName ASC
        """)
    List<PickupLocation> findActiveByStateAndCity(
            @Param("state") String state,
            @Param("city") String city
    );

    @Query("""
        SELECT p FROM PickupLocation p
        WHERE p.isActive = true
          AND p.isArchived = false
          AND (:city IS NULL OR LOWER(p.city) = LOWER(:city))
          AND (:state IS NULL OR LOWER(p.state) = LOWER(:state))
          AND (:pincode IS NULL OR p.pinCode = :pincode)
        ORDER BY p.state ASC, p.city ASC, p.branchName ASC
        """)
    List<PickupLocation> findActiveByCityStateAndPincode(
            @Param("city") String city,
            @Param("state") String state,
            @Param("pincode") String pincode
    );

    @Query("""
        SELECT p FROM PickupLocation p
        WHERE p.isActive = :active
          AND p.isArchived = false
        ORDER BY p.state ASC, p.city ASC, p.branchName ASC
        """)
    List<PickupLocation> findByActiveStatus(@Param("active") boolean active);

    @Query("""
        SELECT p FROM PickupLocation p
        WHERE p.isActive = true
          AND p.isArchived = false
          AND (:state IS NULL OR LOWER(p.state) = LOWER(:state))
          AND (:city IS NULL OR LOWER(p.city) = LOWER(:city))
        ORDER BY p.state ASC, p.city ASC, p.branchName ASC
        """)
    List<PickupLocation> findActiveFiltered(@Param("state") String state, @Param("city") String city);

    @Query("""
        SELECT p FROM PickupLocation p
        WHERE (:state IS NULL OR LOWER(p.state) = LOWER(:state))
          AND (:city IS NULL OR LOWER(p.city) = LOWER(:city))
        ORDER BY p.isArchived ASC, p.isActive DESC, p.state ASC, p.city ASC, p.branchName ASC
        """)
    List<PickupLocation> findAllForAdminFiltered(@Param("state") String state, @Param("city") String city);

    @Query("""
        SELECT p FROM PickupLocation p
        WHERE p.isActive = true
          AND p.isArchived = false
          AND (
            LOWER(p.hubCode) LIKE LOWER(CONCAT('%', :keyword, '%'))
            OR LOWER(p.state) LIKE LOWER(CONCAT('%', :keyword, '%'))
            OR LOWER(p.city) LIKE LOWER(CONCAT('%', :keyword, '%'))
            OR LOWER(p.district) LIKE LOWER(CONCAT('%', :keyword, '%'))
            OR LOWER(p.branchName) LIKE LOWER(CONCAT('%', :keyword, '%'))
            OR LOWER(p.completeAddress) LIKE LOWER(CONCAT('%', :keyword, '%'))
            OR LOWER(p.pinCode) LIKE LOWER(CONCAT('%', :keyword, '%'))
          )
        ORDER BY p.state ASC, p.city ASC, p.branchName ASC
        """)
    List<PickupLocation> searchActiveByKeyword(@Param("keyword") String keyword);

    boolean existsByBranchNameIgnoreCaseAndCityIgnoreCase(String branchName, String city);

    boolean existsByBranchNameIgnoreCaseAndCityIgnoreCaseAndLocationIdNot(
            String branchName,
            String city,
            String locationId
    );

    boolean existsByHubCodeIgnoreCase(String hubCode);

    boolean existsByHubCodeIgnoreCaseAndLocationIdNot(String hubCode, String locationId);
}
