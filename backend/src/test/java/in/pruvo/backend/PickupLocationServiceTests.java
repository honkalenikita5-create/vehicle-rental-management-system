package in.pruvo.backend;

import in.pruvo.backend.common.ApiException;
import in.pruvo.backend.dto.location.CitySummaryResponse;
import in.pruvo.backend.dto.location.PickupLocationResponse;
import in.pruvo.backend.dto.location.StateSummaryResponse;
import in.pruvo.backend.model.PickupLocation;
import in.pruvo.backend.repository.PickupLocationRepository;
import in.pruvo.backend.service.PickupLocationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class PickupLocationServiceTests {

    @Autowired
    private PickupLocationService pickupLocationService;

    @Autowired
    private PickupLocationRepository pickupLocationRepository;

    @BeforeEach
    void setUp() {
        PickupLocation activeBlr = new PickupLocation();
        activeBlr.setLocationId("loc-svc-blr");
        activeBlr.setState("Karnataka");
        activeBlr.setCity("Bengaluru");
        activeBlr.setBranchName("Whitefield ITPL Hub");
        activeBlr.setCompleteAddress("ITPL Main Road, Whitefield, Bengaluru");
        activeBlr.setPinCode("560066");
        activeBlr.setContactNumber("+918041239900");
        activeBlr.setOpeningTime("06:00");
        activeBlr.setClosingTime("23:00");
        activeBlr.setActive(true);

        PickupLocation inactivePun = new PickupLocation();
        inactivePun.setLocationId("loc-svc-pun");
        inactivePun.setState("Maharashtra");
        inactivePun.setCity("Pune");
        inactivePun.setBranchName("Hinjewadi Depot");
        inactivePun.setCompleteAddress("Phase 2, Hinjewadi, Pune");
        inactivePun.setPinCode("411057");
        inactivePun.setContactNumber("+912041239900");
        inactivePun.setOpeningTime("08:00");
        inactivePun.setClosingTime("20:00");
        inactivePun.setActive(false);

        pickupLocationRepository.saveAllAndFlush(List.of(activeBlr, inactivePun));
    }

    @Test
    void fetchesStatesCitiesAndFilteredPickupLocationsViaRepository() {
        List<StateSummaryResponse> states = pickupLocationService.getStates();
        assertThat(states).hasSize(36);
        assertThat(pickupLocationService.getActiveStateNames()).containsExactly("Karnataka");

        List<CitySummaryResponse> kaCities = pickupLocationService.getCities("KA");
        assertThat(kaCities)
                .anySatisfy(c -> {
                    assertThat(c.city()).isEqualTo("Bengaluru");
                    assertThat(c.hasActiveBranches()).isTrue();
                    assertThat(c.activeBranchCount()).isEqualTo(1);
                });
        assertThat(pickupLocationService.getActiveCityNamesByState("Karnataka"))
                .containsExactly("Bengaluru");

        List<PickupLocationResponse> activeOnly = pickupLocationService.getLocations("Karnataka", "Bengaluru", false);
        assertThat(activeOnly).hasSize(1);
        assertThat(activeOnly.get(0).branchName()).isEqualTo("Whitefield ITPL Hub");

        assertThat(pickupLocationService.getLocationsByActiveStatus(false, false))
                .extracting(PickupLocationResponse::locationId)
                .containsExactly("loc-svc-pun");

        assertThatThrownBy(() -> pickupLocationService.getLocationById("loc-svc-pun", false))
                .isInstanceOf(ApiException.class)
                .extracting(ex -> ((ApiException) ex).getStatus())
                .isEqualTo(HttpStatus.FORBIDDEN);

        assertThat(pickupLocationService.getLocationById("loc-svc-pun", true).isActive()).isFalse();
    }

    @Test
    void sortsAndFiltersActiveLocationsByDeviceGpsCoordinates() {
        PickupLocation activeBlr = pickupLocationRepository.findByLocationId("loc-svc-blr").orElseThrow();
        activeBlr.setLatitude(12.9784);
        activeBlr.setLongitude(77.6408);
        pickupLocationRepository.saveAndFlush(activeBlr);

        PickupLocation activeMum = new PickupLocation();
        activeMum.setLocationId("loc-svc-mum");
        activeMum.setState("Maharashtra");
        activeMum.setCity("Mumbai");
        activeMum.setBranchName("BKC Hub");
        activeMum.setCompleteAddress("G Block, Bandra Kurla Complex, Mumbai");
        activeMum.setPinCode("400051");
        activeMum.setContactNumber("+912241239900");
        activeMum.setLatitude(19.0653);
        activeMum.setLongitude(72.8685);
        activeMum.setOpeningTime("06:00");
        activeMum.setClosingTime("23:00");
        activeMum.setActive(true);
        pickupLocationRepository.saveAndFlush(activeMum);

        // User near Mumbai (19.0760, 72.8777) -> Mumbai hub comes first with small distanceKm
        List<PickupLocationResponse> sorted = pickupLocationService.getLocations(
                null, null, false, 19.0760, 72.8777, null, "distance"
        );
        assertThat(sorted).hasSize(2);
        assertThat(sorted.get(0).locationId()).isEqualTo("loc-svc-mum");
        assertThat(sorted.get(0).distanceKm()).isNotNull().isLessThan(5.0);
        assertThat(sorted.get(1).locationId()).isEqualTo("loc-svc-blr");
        assertThat(sorted.get(1).distanceKm()).isGreaterThan(800.0);

        // Within 50 km radius -> only Mumbai hub remains
        List<PickupLocationResponse> nearbyOnly = pickupLocationService.getLocations(
                null, null, false, 19.0760, 72.8777, 50.0, "distance"
        );
        assertThat(nearbyOnly)
                .extracting(PickupLocationResponse::locationId)
                .containsExactly("loc-svc-mum");

        // Missing lng rejects cleanly with 400
        assertThatThrownBy(() -> pickupLocationService.getLocations(null, null, false, 19.07, null, null, null))
                .isInstanceOf(ApiException.class)
                .extracting(ex -> ((ApiException) ex).getStatus())
                .isEqualTo(HttpStatus.BAD_REQUEST);
    }
}
