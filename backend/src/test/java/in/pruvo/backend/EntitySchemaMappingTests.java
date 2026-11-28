package in.pruvo.backend;

import in.pruvo.backend.model.Booking;
import in.pruvo.backend.model.BookingStatus;
import in.pruvo.backend.model.Customer;
import in.pruvo.backend.model.FuelType;
import in.pruvo.backend.model.PickupLocation;
import in.pruvo.backend.model.TransmissionType;
import in.pruvo.backend.model.User;
import in.pruvo.backend.model.UserRole;
import in.pruvo.backend.model.Vehicle;
import in.pruvo.backend.model.VehicleStatus;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
class EntitySchemaMappingTests {

    @PersistenceContext
    private EntityManager entityManager;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    @Transactional
    void persistsUserVehicleAndBookingWithBidirectionalRelationshipsAndPruvoValues() {
        Instant now = Instant.now();

        jdbcTemplate.update(
                "INSERT INTO vehicle_categories (id, name, slug, description, sort_order, created_at, updated_at) " +
                        "VALUES (?, ?, ?, ?, ?, ?, ?)",
                "cat-suvs", "SUVs", "suvs", "Touring SUVs", 1, now, now
        );

        PickupLocation pickupBranch = new PickupLocation();
        pickupBranch.setLocationId("loc-blr-ind");
        pickupBranch.setState("Karnataka");
        pickupBranch.setCity("Bengaluru");
        pickupBranch.setBranchName("Bengaluru - Indiranagar Hub");
        pickupBranch.setCompleteAddress("100 Feet Road, Indiranagar, Bengaluru");
        pickupBranch.setPinCode("560038");
        pickupBranch.setContactNumber("+918041237800");
        pickupBranch.setOpeningTime("06:00");
        pickupBranch.setClosingTime("23:00");
        pickupBranch.setActive(true);
        entityManager.persist(pickupBranch);

        Customer customer = new Customer(
                "Aarav Mehta",
                "AARAV@PRUVO.IN",
                "+919876543210",
                "$2a$12$examplehashvalueexamplehashvalueexamplehashvalue"
        );
        customer.setPreferredCity("Bengaluru");
        entityManager.persist(customer);

        Vehicle vehicle = new Vehicle();
        vehicle.setName("Mahindra XUV700 AX7");
        vehicle.setBrand("Mahindra");
        vehicle.setModel("XUV700");
        vehicle.setVariant("AX7 Luxury Pack");
        vehicle.setYear(2025);
        vehicle.setCategorySlug("suvs");
        vehicle.setFuelType(FuelType.DIESEL);
        vehicle.setTransmission(TransmissionType.AUTOMATIC);
        vehicle.setSeatingCapacity(7);
        vehicle.setLuggageCapacity("Large");
        vehicle.setPricePerDay(new BigDecimal("3600.00"));
        vehicle.setSecurityDeposit(new BigDecimal("5000.00"));
        vehicle.setLocationId("loc-blr-ind");
        vehicle.setStatus(VehicleStatus.AVAILABLE);
        vehicle.setRegistrationNumber("ka03de4102");
        vehicle.setMileageKmplOrRange("15.4 km/l");
        vehicle.setDescription("Flagship 7-seater highway SUV");
        vehicle.setSpecsJson("{\"ac\":true,\"gps\":true,\"abs\":true}");
        vehicle.setImagesJson("[\"/assets/xuv700.jpg\"]");
        vehicle.setFeatured(true);
        vehicle.setDemo(false);
        entityManager.persist(vehicle);

        Booking booking = new Booking();
        booking.setBookingCode("PRV-2026-0001");
        booking.setCustomer(customer);
        booking.setVehicle(vehicle);
        booking.setPickupLocationId("loc-blr-ind");
        booking.setPickupAt(now.plus(1, ChronoUnit.DAYS));
        booking.setReturnAt(now.plus(4, ChronoUnit.DAYS));
        booking.setRentalDays(3);
        booking.setBaseAmount(new BigDecimal("10800.00"));
        booking.setSecurityDeposit(new BigDecimal("5000.00"));
        booking.setDiscountAmount(BigDecimal.ZERO);
        booking.setAdditionalCharges(BigDecimal.ZERO);
        booking.setOptionalChargesJson("[]");
        booking.setTotalEstimatedAmount(new BigDecimal("15800.00"));
        booking.setStatus(BookingStatus.PICKUP_CONFIRMED);
        entityManager.persist(booking);

        entityManager.flush();
        entityManager.clear();

        User reloadedUser = entityManager.find(User.class, customer.getId());
        Vehicle reloadedVehicle = entityManager.find(Vehicle.class, vehicle.getId());
        Booking reloadedBooking = entityManager.find(Booking.class, booking.getId());

        assertThat(reloadedUser).isInstanceOf(Customer.class);
        assertThat(reloadedUser.getUserRole()).isEqualTo(UserRole.CUSTOMER);
        assertThat(reloadedUser.getEmail()).isEqualTo("aarav@pruvo.in");
        assertThat(reloadedUser.getBookings()).hasSize(1);
        assertThat(((Customer) reloadedUser).getPreferredCity()).isEqualTo("Bengaluru");

        assertThat(reloadedVehicle).isNotNull();
        assertThat(reloadedVehicle.getRegistrationNumber()).isEqualTo("KA03DE4102");
        assertThat(reloadedVehicle.getBookings()).hasSize(1);
        assertThat(reloadedVehicle.getHomeLocation().getState()).isEqualTo("Karnataka");

        assertThat(reloadedBooking).isNotNull();
        assertThat(reloadedBooking.getStatus()).isEqualTo(BookingStatus.PICKUP_CONFIRMED);
        assertThat(reloadedBooking.getPickupLocation().getCity()).isEqualTo("Bengaluru");
        assertThat(reloadedBooking.getReturnLocationId()).isEqualTo("loc-blr-ind");

        String storedStatus = jdbcTemplate.queryForObject(
                "SELECT status FROM bookings WHERE id = ?",
                String.class,
                booking.getId()
        );
        assertThat(storedStatus).isEqualTo("Pickup Confirmed");
    }
}
