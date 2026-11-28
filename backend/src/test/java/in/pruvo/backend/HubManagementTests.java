package in.pruvo.backend;

import com.fasterxml.jackson.databind.ObjectMapper;
import in.pruvo.backend.common.DuplicateHubException;
import in.pruvo.backend.common.HubInactiveException;
import in.pruvo.backend.common.HubNotFoundException;
import in.pruvo.backend.common.InvalidHubException;
import in.pruvo.backend.model.Admin;
import in.pruvo.backend.model.BaseEntity;
import in.pruvo.backend.model.Booking;
import in.pruvo.backend.model.BookingStatus;
import in.pruvo.backend.model.Customer;
import in.pruvo.backend.model.FuelType;
import in.pruvo.backend.model.PickupLocation;
import in.pruvo.backend.model.TransmissionType;
import in.pruvo.backend.model.Vehicle;
import in.pruvo.backend.model.VehicleStatus;
import in.pruvo.backend.repository.BookingRepository;
import in.pruvo.backend.repository.PickupLocationRepository;
import in.pruvo.backend.repository.UserRepository;
import in.pruvo.backend.repository.VehicleRepository;
import in.pruvo.backend.security.SessionTokenService;
import in.pruvo.backend.service.HubService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class HubManagementTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private HubService hubService;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private PickupLocationRepository locationRepository;

    @Autowired
    private VehicleRepository vehicleRepository;

    @Autowired
    private BookingRepository bookingRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private SessionTokenService sessionTokenService;

    private String customerToken;
    private String adminToken;

    @BeforeEach
    void setUp() {
        Instant now = Instant.now();

        jdbcTemplate.update(
                "INSERT INTO vehicle_categories (id, name, slug, description, sort_order, created_at, updated_at) " +
                        "VALUES (?, ?, ?, ?, ?, ?, ?)",
                "cat-electric", "Electric", "electric", "Zero-emission EVs", 1, now, now
        );

        Customer customer = new Customer(
                "Ananya Verma",
                "ananya.hub@pruvo.in",
                "+919876540001",
                passwordEncoder.encode("Customer@2026Strong")
        );
        userRepository.saveAndFlush(customer);
        customerToken = sessionTokenService.signToken(customer, false);

        Admin admin = new Admin(
                "Hub Operations Admin",
                "hub.admin@pruvo.in",
                "+919876540099",
                passwordEncoder.encode("Admin@2026Strong")
        );
        userRepository.saveAndFlush(admin);
        adminToken = sessionTokenService.signToken(admin, false);

        PickupLocation jbpHub = new PickupLocation();
        jbpHub.setLocationId("loc-mp-jbp");
        jbpHub.setHubCode("PRV-JBP-01");
        jbpHub.setState("Madhya Pradesh");
        jbpHub.setCity("Jabalpur");
        jbpHub.setDistrict("Jabalpur");
        jbpHub.setBranchName("Jabalpur - Civil Lines Hub");
        jbpHub.setCompleteAddress("South Civil Lines, Near Station Road, Jabalpur");
        jbpHub.setPinCode("482001");
        jbpHub.setContactNumber("+917612401100");
        jbpHub.setLatitude(23.1686);
        jbpHub.setLongitude(79.9339);
        jbpHub.setOpeningTime("07:00");
        jbpHub.setClosingTime("22:00");
        jbpHub.setAvailableVehicleCategories("cars,suvs,electric");
        jbpHub.setActive(true);
        jbpHub.setDemo(true);
        locationRepository.saveAndFlush(jbpHub);

        PickupLocation bhoHub = new PickupLocation();
        bhoHub.setLocationId("loc-mp-bho");
        bhoHub.setHubCode("PRV-BHO-01");
        bhoHub.setState("Madhya Pradesh");
        bhoHub.setCity("Bhopal");
        bhoHub.setDistrict("Bhopal");
        bhoHub.setBranchName("Bhopal - MP Nagar Hub");
        bhoHub.setCompleteAddress("Zone II, MP Nagar, Bhopal");
        bhoHub.setPinCode("462011");
        bhoHub.setContactNumber("+917552401200");
        bhoHub.setLatitude(23.2313);
        bhoHub.setLongitude(77.4326);
        bhoHub.setOpeningTime("06:30");
        bhoHub.setClosingTime("22:30");
        bhoHub.setAvailableVehicleCategories("cars,suvs");
        bhoHub.setActive(true);
        bhoHub.setDemo(true);
        locationRepository.saveAndFlush(bhoHub);

        PickupLocation inactiveHub = new PickupLocation();
        inactiveHub.setLocationId("loc-rj-jai-off");
        inactiveHub.setHubCode("PRV-JAI-OFF");
        inactiveHub.setState("Rajasthan");
        inactiveHub.setCity("Jaipur");
        inactiveHub.setDistrict("Jaipur");
        inactiveHub.setBranchName("Jaipur - Sitapura Depot");
        inactiveHub.setCompleteAddress("Sitapura Industrial Area, Jaipur");
        inactiveHub.setPinCode("302022");
        inactiveHub.setContactNumber("+911412401300");
        inactiveHub.setOpeningTime("08:00");
        inactiveHub.setClosingTime("20:00");
        inactiveHub.setActive(false);
        locationRepository.saveAndFlush(inactiveHub);

        Vehicle evCar = new Vehicle();
        evCar.setId("veh-nexon-ev");
        evCar.setName("Tata Nexon EV Empowered");
        evCar.setBrand("Tata");
        evCar.setModel("Nexon EV");
        evCar.setYear(2025);
        evCar.setCategorySlug("electric");
        evCar.setFuelType(FuelType.ELECTRIC);
        evCar.setTransmission(TransmissionType.AUTOMATIC);
        evCar.setSeatingCapacity(5);
        evCar.setPricePerDay(new BigDecimal("2600.00"));
        evCar.setSecurityDeposit(new BigDecimal("4000.00"));
        evCar.setLocationId("loc-mp-jbp");
        evCar.setStatus(VehicleStatus.AVAILABLE);
        evCar.setRegistrationNumber("MP20EV2025");
        evCar.setMileageKmplOrRange("465 km range");
        evCar.setDescription("Compact electric SUV");
        evCar.setSupportedLocations(Set.of(jbpHub));
        vehicleRepository.saveAndFlush(evCar);

        Booking booking = new Booking();
        booking.setBookingCode("PRV-HUB-BOOK-1");
        booking.setCustomer(customer);
        booking.setVehicle(evCar);
        booking.setPickupLocationId("loc-mp-jbp");
        booking.setReturnLocationId("loc-mp-bho");
        booking.setPickupAt(now.plus(1, ChronoUnit.DAYS));
        booking.setReturnAt(now.plus(3, ChronoUnit.DAYS));
        booking.setRentalDays(2);
        booking.setBaseAmount(new BigDecimal("5200.00"));
        booking.setSecurityDeposit(new BigDecimal("4000.00"));
        booking.setTotalEstimatedAmount(new BigDecimal("9200.00"));
        booking.setStatus(BookingStatus.APPROVED);
        bookingRepository.saveAndFlush(booking);
    }

    @Test
    void verifiesOopInheritanceOverloadingEncapsulationAndCustomExceptions() {
        PickupLocation entity = locationRepository.findByLocationId("loc-mp-jbp").orElseThrow();
        assertThat(entity).isInstanceOf(BaseEntity.class);
        assertThat(entity.getHubCode()).isEqualTo("PRV-JBP-01");
        assertThat(entity.isDemo()).isTrue();

        // Method overloading: 1-arg, 2-arg, 3-arg searchHubs
        assertThat(hubService.searchHubs("Jabalpur"))
                .extracting(res -> res.hubCode())
                .containsExactly("PRV-JBP-01");
        assertThat(hubService.searchHubs("Jabalpur", "Madhya Pradesh"))
                .extracting(res -> res.locationId())
                .containsExactly("loc-mp-jbp");
        assertThat(hubService.searchHubs("Jabalpur", "Madhya Pradesh", "482001"))
                .hasSize(1);

        // Encapsulation setter validation & custom exceptions
        assertThatThrownBy(() -> entity.setPinCode("123"))
                .isInstanceOf(InvalidHubException.class);
        assertThatThrownBy(() -> entity.setLatitude(99.5))
                .isInstanceOf(InvalidHubException.class);
        assertThatThrownBy(() -> hubService.getHubById("loc-does-not-exist", false))
                .isInstanceOf(HubNotFoundException.class);
        assertThatThrownBy(() -> hubService.getHubById("loc-rj-jai-off", false))
                .isInstanceOf(HubInactiveException.class);
        assertThatThrownBy(() -> hubService.transferVehicleBetweenHubs(
                new in.pruvo.backend.dto.location.VehicleTransferRequest("veh-nexon-ev", "loc-mp-jbp", "loc-mp-jbp", "Same hub test"),
                "hub.admin@pruvo.in"
        )).isInstanceOf(DuplicateHubException.class);
    }

    @Test
    void supportsPublicHubApisAndAdminFleetTransfersAndHubBookings() throws Exception {
        // Jabalpur exists under Madhya Pradesh cities with 1 active hub
        mockMvc.perform(get("/api/hubs/cities").param("state", "Madhya Pradesh"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cities[?(@.city == 'Jabalpur')].hasActiveBranches").value(true));

        mockMvc.perform(get("/api/hubs/search")
                        .param("city", "Jabalpur")
                        .param("state", "Madhya Pradesh")
                        .param("pincode", "482001"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hubs", hasSize(1)))
                .andExpect(jsonPath("$.hubs[0].hubCode").value("PRV-JBP-01"))
                .andExpect(jsonPath("$.hubs[0].isDemo").value(true));

        // Customer blocked from admin transfer API
        String transferBody = objectMapper.writeValueAsString(java.util.Map.of(
                "vehicleId", "veh-nexon-ev",
                "fromHubId", "loc-mp-jbp",
                "toHubId", "loc-mp-bho",
                "reason", "Weekend demand spike in Bhopal"
        ));

        mockMvc.perform(post("/api/admin/hubs/transfer-vehicle")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transferBody))
                .andExpect(status().isForbidden());

        // Admin transfers vehicle from Jabalpur hub to Bhopal hub
        mockMvc.perform(post("/api/admin/hubs/transfer-vehicle")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(transferBody))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transfer.fromLocationId").value("loc-mp-jbp"))
                .andExpect(jsonPath("$.transfer.toLocationId").value("loc-mp-bho"));

        // Movement history records the transfer
        mockMvc.perform(get("/api/admin/hubs/transfers")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .param("vehicleId", "veh-nexon-ev"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transfers", hasSize(1)))
                .andExpect(jsonPath("$.transfers[0].toHubName").value("Bhopal - MP Nagar Hub"));

        // Hub bookings endpoint includes bookings picked up or returned at hub
        mockMvc.perform(get("/api/admin/hubs/loc-mp-jbp/bookings")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bookings", hasSize(1)))
                .andExpect(jsonPath("$.bookings[0].bookingCode").value("PRV-HUB-BOOK-1"));
    }
}
