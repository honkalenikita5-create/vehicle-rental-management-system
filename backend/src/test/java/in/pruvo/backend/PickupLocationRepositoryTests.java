package in.pruvo.backend;

import in.pruvo.backend.model.PickupLocation;
import in.pruvo.backend.repository.PickupLocationRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class PickupLocationRepositoryTests {

    @Autowired
    private PickupLocationRepository pickupLocationRepository;

    @BeforeEach
    void seedBranches() {
        pickupLocationRepository.saveAllAndFlush(List.of(
                buildBranch("loc-ka-blr", "Karnataka", "Bengaluru", "Koramangala Hub", "560034", true, false),
                buildBranch("loc-ka-mys", "Karnataka", "Mysuru", "Vijayanagar Hub", "570017", true, false),
                buildBranch("loc-mh-pun-off", "Maharashtra", "Pune", "Koregaon Yard", "411001", false, false),
                buildBranch("loc-mh-bom-arch", "Maharashtra", "Mumbai", "Archived BKC Hub", "400051", false, true)
        ));
    }

    @Test
    void queriesLocationsByStateCityActiveStatusAndKeyword() {
        assertThat(pickupLocationRepository.findDistinctActiveStates())
                .containsExactly("Karnataka");

        assertThat(pickupLocationRepository.findDistinctActiveCitiesByState("karnataka"))
                .containsExactly("Bengaluru", "Mysuru");

        assertThat(pickupLocationRepository.findActiveByState("KARNATAKA"))
                .extracting(PickupLocation::getCity)
                .containsExactly("Bengaluru", "Mysuru");

        assertThat(pickupLocationRepository.findActiveByCity("bengaluru"))
                .extracting(PickupLocation::getBranchName)
                .containsExactly("Koramangala Hub");

        assertThat(pickupLocationRepository.findActiveByStateAndCity("Karnataka", "Mysuru"))
                .extracting(PickupLocation::getPinCode)
                .containsExactly("570017");

        assertThat(pickupLocationRepository.findByActiveStatus(true))
                .hasSize(2);

        assertThat(pickupLocationRepository.findByActiveStatus(false))
                .extracting(PickupLocation::getLocationId)
                .containsExactly("loc-mh-pun-off");

        assertThat(pickupLocationRepository.findActiveByLocationId("loc-mh-pun-off")).isEmpty();
        assertThat(pickupLocationRepository.findActiveByLocationId("loc-ka-blr")).isPresent();

        assertThat(pickupLocationRepository.searchActiveByKeyword("560034"))
                .extracting(PickupLocation::getLocationId)
                .containsExactly("loc-ka-blr");
    }

    private static PickupLocation buildBranch(
            String id,
            String state,
            String city,
            String branchName,
            String pinCode,
            boolean active,
            boolean archived
    ) {
        PickupLocation loc = new PickupLocation();
        loc.setLocationId(id);
        loc.setState(state);
        loc.setCity(city);
        loc.setBranchName(branchName);
        loc.setCompleteAddress(branchName + ", " + city + ", " + state);
        loc.setPinCode(pinCode);
        loc.setContactNumber("+919876543210");
        loc.setOpeningTime("06:00");
        loc.setClosingTime("23:00");
        loc.setActive(active);
        loc.setArchived(archived);
        return loc;
    }
}
