package in.pruvo.backend.controller;

import in.pruvo.backend.common.ApiException;
import in.pruvo.backend.dto.location.CitySummaryResponse;
import in.pruvo.backend.dto.location.LocationAvailableVehiclesResponse;
import in.pruvo.backend.dto.location.LocationSearchResponse;
import in.pruvo.backend.dto.location.PickupLocationResponse;
import in.pruvo.backend.dto.location.StateSummaryResponse;
import in.pruvo.backend.service.PickupLocationService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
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
@RequestMapping("/api/locations")
public class LocationController {

    private final PickupLocationService pickupLocationService;

    public LocationController(PickupLocationService pickupLocationService) {
        this.pickupLocationService = pickupLocationService;
    }

    @GetMapping("/states")
    public ResponseEntity<Map<String, Object>> getStates() {
        List<StateSummaryResponse> states = pickupLocationService.getStates();
        return ResponseEntity.ok(Map.of(
                "states", states,
                "total", states.size()
        ));
    }

    @GetMapping("/cities")
    public ResponseEntity<Map<String, Object>> getCities(
            @RequestParam(required = false) String state
    ) {
        List<CitySummaryResponse> cities = pickupLocationService.getCities(state);
        return ResponseEntity.ok(Map.of(
                "cities", cities,
                "total", cities.size()
        ));
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> getLocations(
            @RequestParam(required = false) String state,
            @RequestParam(required = false) String city,
            @RequestParam(defaultValue = "false") boolean includeInactive,
            @RequestParam(required = false) Double lat,
            @RequestParam(required = false) Double lng,
            @RequestParam(required = false) Double radiusKm,
            @RequestParam(required = false) String sort,
            Authentication authentication
    ) {
        boolean isAdmin = hasAdminAuthority(authentication);
        if (includeInactive) {
            requireAdminAccess(authentication, "viewing inactive or archived pickup branches");
        }

        List<PickupLocationResponse> locations = pickupLocationService.getLocations(
                state,
                city,
                includeInactive && isAdmin,
                lat,
                lng,
                radiusKm,
                sort
        );
        boolean sortedByDistance = lat != null && lng != null
                && (sort == null || sort.isBlank() || "distance".equalsIgnoreCase(sort.trim()));
        if (lat != null && lng != null) {
            return ResponseEntity.ok(Map.of(
                    "locations", locations,
                    "total", locations.size(),
                    "sortedByDistance", sortedByDistance,
                    "userCoords", Map.of("lat", lat, "lng", lng)
            ));
        }
        return ResponseEntity.ok(Map.of(
                "locations", locations,
                "total", locations.size()
        ));
    }

    @GetMapping("/search")
    public ResponseEntity<LocationSearchResponse> searchLocations(
            @RequestParam(defaultValue = "") String keyword
    ) {
        return ResponseEntity.ok(pickupLocationService.searchLocations(keyword));
    }

    @GetMapping("/admin")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Map<String, Object>> getAllLocationsForAdmin(
            @RequestParam(required = false) String state,
            @RequestParam(required = false) String city
    ) {
        List<PickupLocationResponse> locations = pickupLocationService.getLocations(state, city, true);
        return ResponseEntity.ok(Map.of(
                "locations", locations,
                "total", locations.size()
        ));
    }

    @GetMapping("/{id}")
    public ResponseEntity<Map<String, Object>> getLocationById(
            @PathVariable String id,
            Authentication authentication
    ) {
        boolean isAdmin = hasAdminAuthority(authentication);
        try {
            PickupLocationResponse location = pickupLocationService.getLocationById(id, isAdmin);
            return ResponseEntity.ok(Map.of("location", location));
        } catch (ApiException ex) {
            if (ex.getStatus() == HttpStatus.FORBIDDEN && !isAuthenticated(authentication)) {
                throw new ApiException(
                        HttpStatus.UNAUTHORIZED,
                        "Authentication required to access inactive pickup branch details."
                );
            }
            throw ex;
        }
    }

    @GetMapping("/{id}/available-vehicles")
    public ResponseEntity<LocationAvailableVehiclesResponse> getAvailableVehiclesAtLocation(
            @PathVariable String id,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant pickupAt,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant returnAt,
            Authentication authentication
    ) {
        boolean isAdmin = hasAdminAuthority(authentication);
        try {
            return ResponseEntity.ok(
                    pickupLocationService.getAvailableVehiclesAtLocation(id, pickupAt, returnAt, isAdmin)
            );
        } catch (ApiException ex) {
            if (ex.getStatus() == HttpStatus.FORBIDDEN && !isAuthenticated(authentication)) {
                throw new ApiException(
                        HttpStatus.UNAUTHORIZED,
                        "Authentication required to inspect vehicles at an inactive pickup branch."
                );
            }
            throw ex;
        }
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

    private static void requireAdminAccess(Authentication authentication, String actionDescription) {
        if (!isAuthenticated(authentication)) {
            throw new ApiException(
                    HttpStatus.UNAUTHORIZED,
                    "Authentication required for " + actionDescription + "."
            );
        }
        if (!hasAdminAuthority(authentication)) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "Administrator role required for " + actionDescription + "."
            );
        }
    }
}
