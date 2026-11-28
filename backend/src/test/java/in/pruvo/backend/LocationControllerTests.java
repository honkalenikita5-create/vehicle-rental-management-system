package in.pruvo.backend;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import in.pruvo.backend.model.Admin;
import in.pruvo.backend.model.Booking;
import in.pruvo.backend.model.BookingStatus;
import in.pruvo.backend.model.Customer;
import in.pruvo.backend.model.FuelType;
import in.pruvo.backend.model.PickupLocation;
import in.pruvo.backend.model.TransmissionType;
import in.pruvo.backend.model.User;
import in.pruvo.backend.model.Vehicle;
import in.pruvo.backend.model.VehicleStatus;
import in.pruvo.backend.repository.BookingRepository;
import in.pruvo.backend.repository.PickupLocationRepository;
import in.pruvo.backend.repository.UserRepository;
import in.pruvo.backend.repository.VehicleRepository;
import in.pruvo.backend.security.SessionTokenService;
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
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Set;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class LocationControllerTests {

    @Autowired
    private MockMvc mockMvc;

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
                "cat-suvs", "SUVs", "suvs", "Touring SUVs", 1, now, now
        );

        Customer customer = new Customer(
                "Rohan Sharma",
                "rohan@pruvo.in",
                "+919876543211",
                passwordEncoder.encode("Customer@2026Strong")
        );
        userRepository.saveAndFlush(customer);
        customerToken = sessionTokenService.signToken(customer, false);

        Admin admin = new Admin(
                "PRUVO Admin",
                "admin.loc@pruvo.in",
                "+919876543299",
                passwordEncoder.encode("Admin@2026Strong")
        );
        userRepository.saveAndFlush(admin);
        adminToken = sessionTokenService.signToken(admin, false);

        PickupLocation blrBranch = new PickupLocation();
        blrBranch.setLocationId("loc-ka-blr-1");
        blrBranch.setState("Karnataka");
        blrBranch.setCity("Bengaluru");
        blrBranch.setBranchName("Indiranagar 100ft Hub");
        blrBranch.setCompleteAddress("100 Feet Road, Indiranagar, Bengaluru");
        blrBranch.setPinCode("560038");
        blrBranch.setContactNumber("+918041237800");
        blrBranch.setLatitude(12.9784);
        blrBranch.setLongitude(77.6408);
        blrBranch.setOpeningTime("06:00");
        blrBranch.setClosingTime("23:00");
        blrBranch.setActive(true);
        locationRepository.saveAndFlush(blrBranch);

        PickupLocation inactiveBranch = new PickupLocation();
        inactiveBranch.setLocationId("loc-mh-bom-off");
        inactiveBranch.setState("Maharashtra");
        inactiveBranch.setCity("Mumbai");
        inactiveBranch.setBranchName("Andheri Maintenance Yard");
        inactiveBranch.setCompleteAddress("MIDC Central Road, Andheri East, Mumbai");
        inactiveBranch.setPinCode("400093");
        inactiveBranch.setContactNumber("+912241237800");
        inactiveBranch.setOpeningTime("08:00");
        inactiveBranch.setClosingTime("20:00");
        inactiveBranch.setActive(false);
        locationRepository.saveAndFlush(inactiveBranch);

        Vehicle availableSuv = new Vehicle();
        availableSuv.setId("veh-xuv700");
        availableSuv.setName("Mahindra XUV700");
        availableSuv.setBrand("Mahindra");
        availableSuv.setModel("XUV700");
        availableSuv.setYear(2025);
        availableSuv.setCategorySlug("suvs");
        availableSuv.setFuelType(FuelType.DIESEL);
        availableSuv.setTransmission(TransmissionType.AUTOMATIC);
        availableSuv.setSeatingCapacity(7);
        availableSuv.setPricePerDay(new BigDecimal("3500.00"));
        availableSuv.setSecurityDeposit(new BigDecimal("5000.00"));
        availableSuv.setLocationId(blrBranch.getLocationId());
        availableSuv.setStatus(VehicleStatus.AVAILABLE);
        availableSuv.setRegistrationNumber("KA03PR1001");
        availableSuv.setMileageKmplOrRange("15 km/l");
        availableSuv.setDescription("Flagship SUV");
        availableSuv.setSupportedLocations(Set.of(blrBranch));
        vehicleRepository.saveAndFlush(availableSuv);

        Vehicle maintenanceSuv = new Vehicle();
        maintenanceSuv.setId("veh-safari-maint");
        maintenanceSuv.setName("Tata Safari");
        maintenanceSuv.setBrand("Tata");
        maintenanceSuv.setModel("Safari");
        maintenanceSuv.setYear(2025);
        maintenanceSuv.setCategorySlug("suvs");
        maintenanceSuv.setFuelType(FuelType.DIESEL);
        maintenanceSuv.setTransmission(TransmissionType.MANUAL);
        maintenanceSuv.setSeatingCapacity(7);
        maintenanceSuv.setPricePerDay(new BigDecimal("3200.00"));
        maintenanceSuv.setSecurityDeposit(new BigDecimal("5000.00"));
        maintenanceSuv.setLocationId(blrBranch.getLocationId());
        maintenanceSuv.setStatus(VehicleStatus.MAINTENANCE);
        maintenanceSuv.setRegistrationNumber("KA03PR1002");
        maintenanceSuv.setMileageKmplOrRange("16 km/l");
        maintenanceSuv.setDescription("Under scheduled maintenance");
        maintenanceSuv.setSupportedLocations(Set.of(blrBranch));
        vehicleRepository.saveAndFlush(maintenanceSuv);

        // Existing confirmed booking for tomorrow+1d to tomorrow+3d on veh-xuv700
        Booking conflict = new Booking();
        conflict.setBookingCode("PRV-LOC-TEST-1");
        conflict.setCustomer(customer);
        conflict.setVehicle(availableSuv);
        conflict.setPickupLocationId(blrBranch.getLocationId());
        conflict.setReturnLocationId(blrBranch.getLocationId());
        conflict.setPickupAt(now.plus(1, ChronoUnit.DAYS));
        conflict.setReturnAt(now.plus(3, ChronoUnit.DAYS));
        conflict.setRentalDays(2);
        conflict.setBaseAmount(new BigDecimal("7000.00"));
        conflict.setSecurityDeposit(new BigDecimal("5000.00"));
        conflict.setTotalEstimatedAmount(new BigDecimal("12000.00"));
        conflict.setStatus(BookingStatus.APPROVED);
        bookingRepository.saveAndFlush(conflict);
    }

    @Test
    void publicEndpointsReturnSeededStatesCitiesAndActiveBranchesOnly() throws Exception {
        // All 28 States + 8 Union Territories seeded = 36 entries
        mockMvc.perform(get("/api/locations/states"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(36))
                .andExpect(jsonPath("$.states[?(@.name == 'Karnataka')].activeBranchCount").value(1))
                .andExpect(jsonPath("$.states[?(@.name == 'Karnataka')].availableVehicleCount").value(1))
                .andExpect(jsonPath("$.states[?(@.name == 'Delhi')].unionTerritory").value(true))
                .andExpect(jsonPath("$.states[?(@.name == 'Goa')].hasActiveBranches").value(false));

        // Karnataka cities distinguish active branches (Bengaluru) vs supported-only cities (Mysuru)
        mockMvc.perform(get("/api/locations/cities").param("state", "Karnataka"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.cities[?(@.city == 'Bengaluru')].hasActiveBranches").value(true))
                .andExpect(jsonPath("$.cities[?(@.city == 'Bengaluru')].availableVehicleCount").value(1))
                .andExpect(jsonPath("$.cities[?(@.city == 'Mysuru')].hasActiveBranches").value(false))
                .andExpect(jsonPath("$.cities[?(@.city == 'Mysuru')].availableVehicleCount").value(0));

        // Public locations endpoint excludes inactive branches
        mockMvc.perform(get("/api/locations"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.locations", hasSize(1)))
                .andExpect(jsonPath("$.locations[0].locationId").value("loc-ka-blr-1"))
                .andExpect(jsonPath("$.locations[0].pinCode").value("560038"));

        // Keyword search matches PIN code and city
        mockMvc.perform(get("/api/locations/search").param("keyword", "560038"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.branches", hasSize(1)))
                .andExpect(jsonPath("$.branches[0].branchName").value("Indiranagar 100ft Hub"));

        // Unknown state returns 404
        mockMvc.perform(get("/api/locations/cities").param("state", "Atlantis"))
                .andExpect(status().isNotFound());
    }

    @Test
    void inactiveLocationsAndAdminEndpointsEnforceRoleBasedAuthorization() throws Exception {
        // Active location is accessible publicly
        mockMvc.perform(get("/api/locations/loc-ka-blr-1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.location.branchName").value("Indiranagar 100ft Hub"));

        // Inactive branch requires authentication (401) and rejects CUSTOMER (403)
        mockMvc.perform(get("/api/locations/loc-mh-bom-off"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/locations/loc-mh-bom-off")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/locations/loc-mh-bom-off")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.location.isActive").value(false));

        // includeInactive=true and /api/locations/admin are strictly ADMIN-only
        mockMvc.perform(get("/api/locations").param("includeInactive", "true"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/locations")
                        .param("includeInactive", "true")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/locations/admin")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/locations/admin")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.locations", hasSize(2)));
    }

    @Test
    void availableVehiclesExcludesMaintenanceAndOverlappingBookings() throws Exception {
        Instant conflictPickup = Instant.now().plus(2, ChronoUnit.DAYS);
        Instant conflictReturn = Instant.now().plus(4, ChronoUnit.DAYS);

        // Overlaps existing booking -> 0 eligible vehicles (and Maintenance Tata Safari excluded)
        mockMvc.perform(get("/api/locations/loc-ka-blr-1/available-vehicles")
                        .param("pickupAt", conflictPickup.toString())
                        .param("returnAt", conflictReturn.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.availableCount").value(0))
                .andExpect(jsonPath("$.vehicles", hasSize(0)));

        // Non-overlapping window -> returns Mahindra XUV700 only
        Instant freePickup = Instant.now().plus(5, ChronoUnit.DAYS);
        Instant freeReturn = Instant.now().plus(7, ChronoUnit.DAYS);

        mockMvc.perform(get("/api/locations/loc-ka-blr-1/available-vehicles")
                        .param("pickupAt", freePickup.toString())
                        .param("returnAt", freeReturn.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.availableCount").value(1))
                .andExpect(jsonPath("$.vehicles[0].id").value("veh-xuv700"));
    }

    @Test
    void adminCanCreateToggleAndArchiveDependentLocationsSafely() throws Exception {
        String createPayload = """
                {
                  "state": "Goa",
                  "city": "Panaji",
                  "branchName": "Miramar Beach Hub",
                  "completeAddress": "DB Bandodkar Marg, Miramar, Panaji, Goa",
                  "pinCode": "403001",
                  "contactNumber": "+918322461000",
                  "latitude": 15.4825,
                  "longitude": 73.8080,
                  "openingTime": "07:00",
                  "closingTime": "22:00",
                  "isActive": true
                }
                """;

        // Customer is blocked from admin creation
        mockMvc.perform(post("/api/admin/locations")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPayload))
                .andExpect(status().isForbidden());

        // Admin creates Goa branch
        MvcResult createResult = mockMvc.perform(post("/api/admin/locations")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.location.state").value("Goa"))
                .andExpect(jsonPath("$.location.pinCode").value("403001"))
                .andReturn();

        JsonNode createdJson = objectMapper.readTree(createResult.getResponse().getContentAsString());
        String newLocationId = createdJson.get("location").get("locationId").asText();

        // Admin toggles status via PATCH
        mockMvc.perform(patch("/api/admin/locations/" + newLocationId + "/status")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"isActive\": false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.location.isActive").value(false));

        // Branch with no dependencies is permanently deleted
        mockMvc.perform(delete("/api/admin/locations/" + newLocationId)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deleted").value(true))
                .andExpect(jsonPath("$.action").value("DELETED"));

        // Branch with dependent booking is archived instead of deleted
        mockMvc.perform(delete("/api/admin/locations/loc-ka-blr-1")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.archived").value(true))
                .andExpect(jsonPath("$.action").value("ARCHIVED"))
                .andExpect(jsonPath("$.location.isArchived").value(true));
    }

    @Test
    void locationsEndpointSortsAndFiltersByGpsCoordinates() throws Exception {
        PickupLocation mumbaiHub = new PickupLocation();
        mumbaiHub.setLocationId("loc-mh-mum-gps");
        mumbaiHub.setState("Maharashtra");
        mumbaiHub.setCity("Mumbai");
        mumbaiHub.setBranchName("Bandra Kurla Hub");
        mumbaiHub.setCompleteAddress("G Block, BKC, Mumbai");
        mumbaiHub.setPinCode("400051");
        mumbaiHub.setContactNumber("+912241237999");
        mumbaiHub.setLatitude(19.0653);
        mumbaiHub.setLongitude(72.8685);
        mumbaiHub.setOpeningTime("06:00");
        mumbaiHub.setClosingTime("23:00");
        mumbaiHub.setActive(true);
        locationRepository.saveAndFlush(mumbaiHub);

        mockMvc.perform(get("/api/locations")
                        .param("lat", "19.0760")
                        .param("lng", "72.8777")
                        .param("sort", "distance"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sortedByDistance").value(true))
                .andExpect(jsonPath("$.locations", hasSize(2)))
                .andExpect(jsonPath("$.locations[0].locationId").value("loc-mh-mum-gps"))
                .andExpect(jsonPath("$.locations[1].locationId").value("loc-ka-blr-1"));

        mockMvc.perform(get("/api/locations")
                        .param("lat", "19.0760")
                        .param("lng", "72.8777")
                        .param("radiusKm", "25"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.locations", hasSize(1)))
                .andExpect(jsonPath("$.locations[0].locationId").value("loc-mh-mum-gps"));

        mockMvc.perform(get("/api/locations").param("lat", "19.0760"))
                .andExpect(status().isBadRequest());
    }
}
