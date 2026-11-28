package in.pruvo.backend;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import in.pruvo.backend.model.Admin;
import in.pruvo.backend.model.User;
import in.pruvo.backend.repository.UserRepository;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class AuthControllerTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Test
    void registerLoginMeAndLogoutFlowWorksWithBearerAndHttpOnlyCookie() throws Exception {
        String registerPayload = """
                {
                  "fullName": "Neha Kulkarni",
                  "email": "neha.kulkarni@example.in",
                  "phone": "9876543210",
                  "password": "Pruvo@2026Strong",
                  "confirmPassword": "Pruvo@2026Strong",
                  "acceptTerms": true
                }
                """;

        MvcResult regResult = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(registerPayload))
                .andExpect(status().isCreated())
                .andExpect(header().exists(HttpHeaders.SET_COOKIE))
                .andExpect(jsonPath("$.user.email").value("neha.kulkarni@example.in"))
                .andExpect(jsonPath("$.user.phone").value("+919876543210"))
                .andExpect(jsonPath("$.user.role").value("CUSTOMER"))
                .andExpect(jsonPath("$.user.isActive").value(true))
                .andExpect(jsonPath("$.user.passwordHash").doesNotExist())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andReturn();

        JsonNode regJson = objectMapper.readTree(regResult.getResponse().getContentAsString());
        String regToken = regJson.get("token").asText();

        // Duplicate registration returns 409 Conflict with PRUVO error schema
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(registerPayload))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("An account with this email address already exists."));

        // /api/auth/me with Bearer token restores user session
        mockMvc.perform(get("/api/auth/me")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + regToken))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "private, no-store"))
                .andExpect(jsonPath("$.user.email").value("neha.kulkarni@example.in"))
                .andExpect(jsonPath("$.token").isNotEmpty());

        // Login returns fresh session cookie and Bearer token
        String loginPayload = """
                {
                  "email": "NEHA.KULKARNI@EXAMPLE.IN",
                  "password": "Pruvo@2026Strong",
                  "portal": "CUSTOMER",
                  "rememberMe": true
                }
                """;

        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(loginPayload))
                .andExpect(status().isOk())
                .andExpect(header().exists(HttpHeaders.SET_COOKIE))
                .andExpect(jsonPath("$.user.fullName").value("Neha Kulkarni"))
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andReturn();

        Cookie sessionCookie = loginResult.getResponse().getCookie("driveease_session");
        assertThat(sessionCookie).isNotNull();

        // /api/auth/me with HttpOnly cookie restores user session
        mockMvc.perform(get("/api/auth/me")
                        .cookie(sessionCookie))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.email").value("neha.kulkarni@example.in"));

        // Logout clears session cookie
        mockMvc.perform(post("/api/auth/logout")
                        .header("X-Requested-With", "PRUVO-App")
                        .cookie(sessionCookie))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, org.hamcrest.Matchers.containsString("Max-Age=0")))
                .andExpect(jsonPath("$.message").value("Logged out successfully."));

        // Unauthenticated /api/auth/me matches AuthContext contract: 200 with null user/token
        mockMvc.perform(get("/api/auth/me"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user").isEmpty())
                .andExpect(jsonPath("$.token").isEmpty());
    }

    @Test
    void customerCannotLogIntoAdminPortalAndAdminCannotLogIntoCustomerPortal() throws Exception {
        User admin = new Admin(
                "PRUVO Admin",
                "admin@pruvo.in",
                "+919999988888",
                passwordEncoder.encode("Admin@2026Strong")
        );
        admin.setActive(true);
        userRepository.saveAndFlush(admin);

        mockMvc.perform(get("/api/auth/admin-status"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hasAdmin").value(true));

        // Admin trying CUSTOMER portal is rejected with 403
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "admin@pruvo.in",
                                  "password": "Admin@2026Strong",
                                  "portal": "CUSTOMER"
                                }
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("Please use the Admin Login tab to sign in to an administrator account."));

        // Admin using ADMIN portal succeeds
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "email": "admin@pruvo.in",
                                  "password": "Admin@2026Strong",
                                  "portal": "ADMIN"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.user.role").value("ADMIN"));
    }
}
