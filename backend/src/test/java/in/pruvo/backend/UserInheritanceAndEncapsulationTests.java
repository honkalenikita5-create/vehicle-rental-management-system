package in.pruvo.backend;

import in.pruvo.backend.model.Admin;
import in.pruvo.backend.model.Customer;
import in.pruvo.backend.model.User;
import in.pruvo.backend.model.UserRole;
import in.pruvo.backend.repository.AdminRepository;
import in.pruvo.backend.repository.CustomerRepository;
import in.pruvo.backend.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.lang.reflect.Modifier;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class UserInheritanceAndEncapsulationTests {

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private CustomerRepository customerRepository;

    @Autowired
    private AdminRepository adminRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void userIsAbstractAndEnforcesEncapsulationValidationRules() {
        assertThat(Modifier.isAbstract(User.class.getModifiers())).isTrue();

        Customer customer = new Customer(
                "Ananya Verma",
                "  ANANYA@PRUVO.IN ",
                "+919876543210",
                "$2a$12$examplehashvalueexamplehashvalueexamplehashvalue",
                "ka03 20240012345",
                "Bengaluru"
        );
        assertThat(customer.getEmail()).isEqualTo("ananya@pruvo.in");
        assertThat(customer.getDrivingLicenceNumber()).isEqualTo("KA03 20240012345");
        assertThat(customer.getUserRole()).isEqualTo(UserRole.CUSTOMER);

        customer.addLoyaltyPoints(250);
        customer.redeemLoyaltyPoints(50);
        assertThat(customer.getLoyaltyPoints()).isEqualTo(200);

        assertThatThrownBy(() -> customer.setEmail("invalid-email"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> customer.setFullName("A"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> customer.setLoyaltyPoints(-10))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> customer.redeemLoyaltyPoints(500))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> customer.setRole(UserRole.ADMIN))
                .isInstanceOf(IllegalArgumentException.class);

        Admin admin = new Admin(
                "Vikram Rao",
                "vikram.rao@pruvo.in",
                "+919900112233",
                "$2a$12$examplehashvalueexamplehashvalueexamplehashvalue",
                "emp-042",
                "Fleet Operations",
                "Karnataka"
        );
        assertThat(admin.getEmployeeCode()).isEqualTo("EMP-042");
        assertThat(admin.getUserRole()).isEqualTo(UserRole.ADMIN);

        assertThatThrownBy(() -> admin.setDepartment("   "))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> admin.setRole(UserRole.CUSTOMER))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void supportsRuntimePolymorphismAndJoinedTablePersistenceAcrossUsersCustomersAndAdmins() {
        User customerRef = new Customer(
                "Kavya Nair",
                "kavya.nair@pruvo.in",
                "+919811223344",
                "$2a$12$examplehashvalueexamplehashvalueexamplehashvalue",
                "KL0720250008899",
                "Kochi"
        );
        ((Customer) customerRef).addLoyaltyPoints(120);

        User adminRef = new Admin(
                "Siddharth Menon",
                "siddharth.menon@pruvo.in",
                "+919822334455",
                "$2a$12$examplehashvalueexamplehashvalueexamplehashvalue",
                "PRV-ADM-001",
                "Pan-India Hub Ops",
                "PAN_INDIA"
        );

        userRepository.saveAllAndFlush(List.of(customerRef, adminRef));

        assertThat(customerRef.displayDashboard()).contains("Customer Dashboard", "Kavya Nair", "120");
        assertThat(adminRef.displayDashboard()).contains("Admin Dashboard", "Siddharth Menon", "Pan-India Hub Ops");

        User fetchedCustomer = userRepository.findByEmailIgnoreCase("kavya.nair@pruvo.in").orElseThrow();
        User fetchedAdmin = userRepository.findByEmailIgnoreCase("siddharth.menon@pruvo.in").orElseThrow();

        assertThat(fetchedCustomer).isInstanceOf(Customer.class);
        assertThat(fetchedAdmin).isInstanceOf(Admin.class);

        assertThat(customerRepository.findByLoyaltyPointsGreaterThanEqualOrderByLoyaltyPointsDesc(100))
                .extracting(Customer::getEmail)
                .containsExactly("kavya.nair@pruvo.in");
        assertThat(adminRepository.findByEmployeeCodeIgnoreCase("PRV-ADM-001"))
                .isPresent();
        assertThat(userRepository.countByRole(UserRole.ADMIN)).isEqualTo(1);
        assertThat(userRepository.countByRole(UserRole.CUSTOMER)).isEqualTo(1);

        Integer customerRowCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM customers WHERE user_id = ?",
                Integer.class,
                fetchedCustomer.getId()
        );
        Integer adminRowCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM admins WHERE user_id = ?",
                Integer.class,
                fetchedAdmin.getId()
        );
        assertThat(customerRowCount).isEqualTo(1);
        assertThat(adminRowCount).isEqualTo(1);
    }
}
