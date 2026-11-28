package com.pruvo.service;

import in.pruvo.backend.common.HubInactiveException;
import in.pruvo.backend.common.HubNotFoundException;
import in.pruvo.backend.common.InvalidHubException;
import in.pruvo.backend.dto.location.PickupLocationResponse;
import in.pruvo.backend.model.IndianState;
import in.pruvo.backend.model.PickupLocation;
import in.pruvo.backend.repository.IndianStateRepository;
import in.pruvo.backend.repository.PickupLocationRepository;
import in.pruvo.backend.service.PickupLocationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class HubServiceImplTest {

    @Mock
    private PickupLocationRepository pickupLocationRepository;

    @Mock
    private IndianStateRepository indianStateRepository;

    @Mock
    private PickupLocationService pickupLocationService;

    private HubService hubService;
    private PickupLocation jabalpurHub;
    private PickupLocation delhiHub;
    private PickupLocation unmappedHub;
    private PickupLocation inactiveHub;

    @BeforeEach
    void setUp() {
        hubService = new HubServiceImpl(pickupLocationRepository, indianStateRepository, pickupLocationService);

        jabalpurHub = buildHub(
                "loc-mp-jbp", "PRV-JBP-01", "Madhya Pradesh", "Jabalpur",
                "Jabalpur - Civil Lines Hub", "482001", 23.1686, 79.9339,
                "cars,suvs,electric", true
        );
        delhiHub = buildHub(
                "loc-del-cp", "PRV-DEL-01", "Delhi", "New Delhi",
                "New Delhi - Connaught Place Hub", "110001", 28.6315, 77.2167,
                "cars,suvs,luxury", true
        );
        unmappedHub = buildHub(
                "loc-mp-ind", "PRV-IND-01", "Madhya Pradesh", "Indore",
                "Indore - Vijay Nagar Hub", "452010", null, null,
                "cars,suvs", true
        );
        inactiveHub = buildHub(
                "loc-rj-jai-off", "PRV-JAI-OFF", "Rajasthan", "Jaipur",
                "Jaipur - Sitapura Depot", "302022", 26.7800, 75.8200,
                "cars", false
        );

        lenient().when(pickupLocationService.toLocationResponse(any(PickupLocation.class), anyBoolean()))
                .thenAnswer(inv -> {
                    PickupLocation loc = inv.getArgument(0);
                    return PickupLocationResponse.from(loc, 2L, 2L, 0L);
                });

        lenient().when(pickupLocationService.toLocationResponse(any(PickupLocation.class), anyBoolean(), any()))
                .thenAnswer(inv -> {
                    PickupLocation loc = inv.getArgument(0);
                    Double dist = inv.getArgument(2);
                    return PickupLocationResponse.from(loc, 2L, 2L, 0L, dist);
                });
    }

    @Test
    void searchHubsSingleCityOverloadReturnsSortedMatchesAndRejectsBlankCity() {
        when(pickupLocationRepository.findActiveByCity("Jabalpur")).thenReturn(List.of(jabalpurHub));

        List<PickupLocationResponse> results = hubService.searchHubs("  Jabalpur  ");

        assertThat(results).hasSize(1);
        assertThat(results.get(0).hubCode()).isEqualTo("PRV-JBP-01");
        verify(pickupLocationRepository).findActiveByCity("Jabalpur");

        assertThatThrownBy(() -> hubService.searchHubs("   "))
                .isInstanceOf(InvalidHubException.class);
    }

    @Test
    void searchHubsCityAndStateOverloadResolvesStateCodeAndFiltersByPincodeAndCategory() {
        IndianState mp = new IndianState();
        mp.setCode("MP");
        mp.setName("Madhya Pradesh");
        mp.setUnionTerritory(false);
        when(indianStateRepository.findByNameIgnoreCase("MP")).thenReturn(Optional.empty());
        when(indianStateRepository.findByCodeIgnoreCase("MP")).thenReturn(Optional.of(mp));
        when(pickupLocationRepository.findActiveByCityStateAndPincode("Jabalpur", "Madhya Pradesh", null))
                .thenReturn(List.of(jabalpurHub));
        when(pickupLocationRepository.findActiveByCityStateAndPincode("Jabalpur", "Madhya Pradesh", "482001"))
                .thenReturn(List.of(jabalpurHub));

        List<PickupLocationResponse> stateMatches = hubService.searchHubs("Jabalpur", "MP");
        assertThat(stateMatches).extracting(PickupLocationResponse::city).containsExactly("Jabalpur");

        List<PickupLocationResponse> evMatches = hubService.searchHubs("Jabalpur", "MP", "482001", "electric");
        assertThat(evMatches).hasSize(1);

        List<PickupLocationResponse> bikeMatches = hubService.searchHubs("Jabalpur", "MP", "482001", "bikes");
        assertThat(bikeMatches).isEmpty();

        assertThatThrownBy(() -> hubService.searchHubs("Jabalpur", "MP", "123"))
                .isInstanceOf(InvalidHubException.class);
    }

    @Test
    void searchHubsGeoRadiusOverloadExcludesNullCoordinatesAndSortsNearestFirst() {
        when(pickupLocationRepository.findByActiveStatus(true))
                .thenReturn(List.of(delhiHub, unmappedHub, jabalpurHub));

        // Query near Jabalpur with 50 km radius: only Jabalpur matches (Delhi > 650km away, Indore has null coords)
        List<PickupLocationResponse> nearby = hubService.searchHubs(23.17, 79.93, 50.0);
        assertThat(nearby).hasSize(1);
        assertThat(nearby.get(0).hubCode()).isEqualTo("PRV-JBP-01");
        assertThat(nearby.get(0).distanceKm()).isNotNull().isLessThanOrEqualTo(50.0);

        assertThatThrownBy(() -> hubService.searchHubs(95.0, 77.0, 25.0))
                .isInstanceOf(InvalidHubException.class);
        assertThatThrownBy(() -> hubService.searchHubs(23.17, 79.93, 0.0))
                .isInstanceOf(InvalidHubException.class);
    }

    @Test
    void getHubByIdEnforcesActiveStatusForCustomers() {
        when(pickupLocationRepository.findByLocationId("loc-rj-jai-off")).thenReturn(Optional.of(inactiveHub));
        when(pickupLocationRepository.findByLocationId("missing")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> hubService.getHubById("loc-rj-jai-off", false))
                .isInstanceOf(HubInactiveException.class);
        assertThat(hubService.getHubById("loc-rj-jai-off", true).hubCode()).isEqualTo("PRV-JAI-OFF");
        assertThatThrownBy(() -> hubService.getHubById("missing", false))
                .isInstanceOf(HubNotFoundException.class);
    }

    private static PickupLocation buildHub(
            String id,
            String hubCode,
            String state,
            String city,
            String branchName,
            String pinCode,
            Double lat,
            Double lng,
            String categories,
            boolean active
    ) {
        PickupLocation loc = new PickupLocation();
        loc.setLocationId(id);
        loc.setHubCode(hubCode);
        loc.setState(state);
        loc.setCity(city);
        loc.setDistrict(city);
        loc.setBranchName(branchName);
        loc.setCompleteAddress("Station Road, " + city);
        loc.setPinCode(pinCode);
        loc.setContactNumber("+919876543210");
        loc.setLatitude(lat);
        loc.setLongitude(lng);
        loc.setOpeningTime("07:00");
        loc.setClosingTime("22:00");
        loc.setAvailableVehicleCategories(categories);
        loc.setActive(active);
        return loc;
    }
}
