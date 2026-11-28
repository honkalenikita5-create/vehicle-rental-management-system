package in.pruvo.backend.controller;

import in.pruvo.backend.dto.location.CityCreateRequest;
import in.pruvo.backend.dto.location.CitySummaryResponse;
import in.pruvo.backend.dto.location.LocationStatusUpdateRequest;
import in.pruvo.backend.dto.location.LocationUpsertRequest;
import in.pruvo.backend.dto.location.PickupLocationResponse;
import in.pruvo.backend.service.AdminLocationService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/admin/locations")
@PreAuthorize("hasRole('ADMIN')")
public class AdminLocationController {

    private final AdminLocationService adminLocationService;

    public AdminLocationController(AdminLocationService adminLocationService) {
        this.adminLocationService = adminLocationService;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> listLocations(
            @RequestParam(required = false) String state,
            @RequestParam(required = false) String city
    ) {
        List<PickupLocationResponse> locations = adminLocationService.listAll(state, city);
        return ResponseEntity.ok(Map.of(
                "locations", locations,
                "total", locations.size()
        ));
    }

    @PostMapping("/cities")
    public ResponseEntity<Map<String, Object>> createSupportedCity(
            @Valid @RequestBody CityCreateRequest request
    ) {
        CitySummaryResponse created = adminLocationService.createSupportedCity(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("city", created));
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> createLocation(
            @Valid @RequestBody LocationUpsertRequest request
    ) {
        PickupLocationResponse created = adminLocationService.createLocation(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("location", created));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> updateLocation(
            @PathVariable String id,
            @Valid @RequestBody LocationUpsertRequest request
    ) {
        PickupLocationResponse updated = adminLocationService.updateLocation(id, request);
        return ResponseEntity.ok(Map.of("location", updated));
    }

    @PatchMapping("/{id}/status")
    public ResponseEntity<Map<String, Object>> updateLocationStatus(
            @PathVariable String id,
            @Valid @RequestBody LocationStatusUpdateRequest request
    ) {
        PickupLocationResponse updated = adminLocationService.updateStatus(id, Boolean.TRUE.equals(request.isActive()));
        return ResponseEntity.ok(Map.of("location", updated));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, Object>> deleteOrArchiveLocation(@PathVariable String id) {
        return ResponseEntity.ok(adminLocationService.deleteOrArchive(id));
    }
}
