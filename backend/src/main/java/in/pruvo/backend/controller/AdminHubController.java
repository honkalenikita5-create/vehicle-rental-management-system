package in.pruvo.backend.controller;

import in.pruvo.backend.dto.location.AvailableVehicleResponse;
import in.pruvo.backend.dto.location.HubBookingSummaryResponse;
import in.pruvo.backend.dto.location.HubVehicleAssignRequest;
import in.pruvo.backend.dto.location.LocationStatusUpdateRequest;
import in.pruvo.backend.dto.location.LocationUpsertRequest;
import in.pruvo.backend.dto.location.PickupLocationResponse;
import in.pruvo.backend.dto.location.VehicleTransferRequest;
import in.pruvo.backend.dto.location.VehicleTransferResponse;
import in.pruvo.backend.service.HubService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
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
@RequestMapping("/api/admin/hubs")
@PreAuthorize("hasRole('ADMIN')")
public class AdminHubController {

    private final HubService hubService;

    public AdminHubController(HubService hubService) {
        this.hubService = hubService;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> listAllHubs(
            @RequestParam(required = false) String state,
            @RequestParam(required = false) String city
    ) {
        List<PickupLocationResponse> hubs = hubService.listAllHubsForAdmin(state, city);
        return ResponseEntity.ok(Map.of(
                "hubs", hubs,
                "locations", hubs,
                "total", hubs.size()
        ));
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> createHub(@Valid @RequestBody LocationUpsertRequest request) {
        PickupLocationResponse created = hubService.createHub(request);
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("hub", created, "location", created));
    }

    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> updateHub(
            @PathVariable String id,
            @Valid @RequestBody LocationUpsertRequest request
    ) {
        PickupLocationResponse updated = hubService.updateHub(id, request);
        return ResponseEntity.ok(Map.of("hub", updated, "location", updated));
    }

    @PatchMapping("/{id}/status")
    public ResponseEntity<Map<String, Object>> updateHubStatus(
            @PathVariable String id,
            @Valid @RequestBody LocationStatusUpdateRequest request
    ) {
        PickupLocationResponse updated = hubService.updateHubStatus(id, Boolean.TRUE.equals(request.isActive()));
        return ResponseEntity.ok(Map.of("hub", updated, "location", updated));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, Object>> deleteOrArchiveHub(@PathVariable String id) {
        return ResponseEntity.ok(hubService.deleteOrArchiveHub(id));
    }

    @PostMapping("/{id}/assign-vehicle")
    public ResponseEntity<Map<String, Object>> assignVehicleToHub(
            @PathVariable String id,
            @Valid @RequestBody HubVehicleAssignRequest request
    ) {
        List<AvailableVehicleResponse> assigned = hubService.assignVehiclesToHub(id, request);
        return ResponseEntity.ok(Map.of(
                "hubId", id,
                "assignedVehicles", assigned,
                "total", assigned.size()
        ));
    }

    @PostMapping("/transfer-vehicle")
    public ResponseEntity<Map<String, Object>> transferVehicleBetweenHubs(
            @Valid @RequestBody VehicleTransferRequest request,
            Authentication authentication
    ) {
        String adminId = authentication != null ? authentication.getName() : "admin";
        VehicleTransferResponse transfer = hubService.transferVehicleBetweenHubs(request, adminId);
        return ResponseEntity.ok(Map.of("transfer", transfer));
    }

    @GetMapping("/transfers")
    public ResponseEntity<Map<String, Object>> getTransferHistory(
            @RequestParam(required = false) String hubId,
            @RequestParam(required = false) String vehicleId
    ) {
        List<VehicleTransferResponse> transfers = hubService.getTransferHistory(hubId, vehicleId);
        return ResponseEntity.ok(Map.of(
                "transfers", transfers,
                "total", transfers.size()
        ));
    }

    @GetMapping("/{id}/bookings")
    public ResponseEntity<Map<String, Object>> getHubBookings(@PathVariable String id) {
        List<HubBookingSummaryResponse> bookings = hubService.getHubBookings(id);
        return ResponseEntity.ok(Map.of(
                "hubId", id,
                "bookings", bookings,
                "total", bookings.size()
        ));
    }
}
