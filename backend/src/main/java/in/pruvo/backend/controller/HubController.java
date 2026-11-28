package in.pruvo.backend.controller;

import in.pruvo.backend.common.ApiException;
import in.pruvo.backend.dto.location.CitySummaryResponse;
import in.pruvo.backend.dto.location.LocationAvailableVehiclesResponse;
import in.pruvo.backend.dto.location.PickupLocationResponse;
import in.pruvo.backend.dto.location.StateSummaryResponse;
import in.pruvo.backend.service.HubService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/hubs")
public class HubController {

    private final HubService hubService;

    public HubController(HubService hubService) {
        this.hubService = hubService;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> listHubs(
            @RequestParam(required = false) String state,
            @RequestParam(required = false) String city,
            @RequestParam(required = false) String category
    ) {
        List<PickupLocationResponse> hubs = hubService.listActiveHubs(state, city, category);
        return ResponseEntity.ok(Map.of(
                "hubs", hubs,
                "locations", hubs,
                "total", hubs.size()
        ));
    }

    @GetMapping("/states")
    public ResponseEntity<Map<String, Object>> listStates() {
        List<StateSummaryResponse> states = hubService.listStates();
        return ResponseEntity.ok(Map.of(
                "states", states,
                "total", states.size()
        ));
    }

    @GetMapping("/cities")
    public ResponseEntity<Map<String, Object>> listCities(@RequestParam(required = false) String state) {
        List<CitySummaryResponse> cities = hubService.listCitiesByState(state);
        return ResponseEntity.ok(Map.of(
                "cities", cities,
                "total", cities.size()
        ));
    }

    @GetMapping("/search")
    public ResponseEntity<Map<String, Object>> searchHubs(
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String city,
            @RequestParam(required = false) String state,
            @RequestParam(required = false) String pincode
    ) {
        if (keyword != null && !keyword.isBlank() && city == null && state == null && pincode == null) {
            var res = hubService.searchByKeyword(keyword);
            return ResponseEntity.ok(Map.of(
                    "keyword", res.keyword(),
                    "hubs", res.branches(),
                    "branches", res.branches(),
                    "cities", res.cities(),
                    "total", res.totalBranches(),
                    "totalBranches", res.totalBranches(),
                    "totalCities", res.totalCities()
            ));
        }

        List<PickupLocationResponse> hubs;
        if (pincode != null && !pincode.isBlank()) {
            hubs = hubService.searchHubs(city, state, pincode);
        } else if (state != null && !state.isBlank()) {
            hubs = hubService.searchHubs(city, state);
        } else {
            hubs = hubService.searchHubs(city);
        }

        return ResponseEntity.ok(Map.of(
                "hubs", hubs,
                "branches", hubs,
                "total", hubs.size(),
                "totalBranches", hubs.size()
        ));
    }

    @GetMapping("/nearby")
    public ResponseEntity<Map<String, Object>> findNearbyHubs(
            @RequestParam Double latitude,
            @RequestParam Double longitude,
            @RequestParam(required = false) Double radiusKm
    ) {
        List<PickupLocationResponse> hubs = hubService.getNearbyHubs(latitude, longitude, radiusKm);
        return ResponseEntity.ok(Map.of(
                "hubs", hubs,
                "locations", hubs,
                "total", hubs.size(),
                "userCoords", Map.of("lat", latitude, "lng", longitude)
        ));
    }

    @GetMapping("/{id}")
    public ResponseEntity<Map<String, Object>> getHubById(
            @PathVariable String id,
            Authentication authentication
    ) {
        boolean isAdmin = hasAdminAuthority(authentication);
        try {
            PickupLocationResponse hub = hubService.getHubById(id, isAdmin);
            return ResponseEntity.ok(Map.of("hub", hub, "location", hub));
        } catch (ApiException ex) {
            if (ex.getStatus() == HttpStatus.FORBIDDEN && !isAuthenticated(authentication)) {
                throw new ApiException(
                        HttpStatus.UNAUTHORIZED,
                        "Authentication required to inspect inactive pickup hub details."
                );
            }
            throw ex;
        }
    }

    @GetMapping("/{id}/available-vehicles")
    public ResponseEntity<LocationAvailableVehiclesResponse> getAvailableVehiclesAtHub(
            @PathVariable String id,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant pickupAt,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant returnAt,
            Authentication authentication
    ) {
        boolean isAdmin = hasAdminAuthority(authentication);
        return ResponseEntity.ok(hubService.getAvailableVehiclesAtHub(id, pickupAt, returnAt, isAdmin));
    }

    private static boolean isAuthenticated(Authentication authentication) {
        return authentication != null
                && authentication.isAuthenticated()
                && !(authentication instanceof AnonymousAuthenticationToken);
    }

    private static boolean hasAdminAuthority(Authentication authentication) {
        if (!isAuthenticated(authentication)) {
            return false;
        }
        return authentication.getAuthorities().stream()
                .anyMatch(auth -> "ROLE_ADMIN".equals(auth.getAuthority()));
    }
}
