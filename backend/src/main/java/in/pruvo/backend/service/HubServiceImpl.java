package in.pruvo.backend.service;

import in.pruvo.backend.common.DuplicateHubException;
import in.pruvo.backend.common.HubInactiveException;
import in.pruvo.backend.common.HubNotFoundException;
import in.pruvo.backend.common.InvalidHubException;
import in.pruvo.backend.dto.location.AvailableVehicleResponse;
import in.pruvo.backend.dto.location.CitySummaryResponse;
import in.pruvo.backend.dto.location.HubBookingSummaryResponse;
import in.pruvo.backend.dto.location.HubVehicleAssignRequest;
import in.pruvo.backend.dto.location.LocationAvailableVehiclesResponse;
import in.pruvo.backend.dto.location.LocationSearchResponse;
import in.pruvo.backend.dto.location.LocationUpsertRequest;
import in.pruvo.backend.dto.location.PickupLocationResponse;
import in.pruvo.backend.dto.location.StateSummaryResponse;
import in.pruvo.backend.dto.location.VehicleTransferRequest;
import in.pruvo.backend.dto.location.VehicleTransferResponse;
import in.pruvo.backend.model.Booking;
import in.pruvo.backend.model.PickupLocation;
import in.pruvo.backend.model.Vehicle;
import in.pruvo.backend.model.VehicleTransferLog;
import in.pruvo.backend.repository.BookingRepository;
import in.pruvo.backend.repository.PickupLocationRepository;
import in.pruvo.backend.repository.VehicleRepository;
import in.pruvo.backend.repository.VehicleTransferLogRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@Transactional
public class HubServiceImpl implements HubService {

    private final PickupLocationService pickupLocationService;
    private final AdminLocationService adminLocationService;
    private final PickupLocationRepository pickupLocationRepository;
    private final VehicleRepository vehicleRepository;
    private final BookingRepository bookingRepository;
    private final VehicleTransferLogRepository transferLogRepository;

    public HubServiceImpl(
            PickupLocationService pickupLocationService,
            AdminLocationService adminLocationService,
            PickupLocationRepository pickupLocationRepository,
            VehicleRepository vehicleRepository,
            BookingRepository bookingRepository,
            VehicleTransferLogRepository transferLogRepository
    ) {
        this.pickupLocationService = pickupLocationService;
        this.adminLocationService = adminLocationService;
        this.pickupLocationRepository = pickupLocationRepository;
        this.vehicleRepository = vehicleRepository;
        this.bookingRepository = bookingRepository;
        this.transferLogRepository = transferLogRepository;
    }

    @Override
    @Transactional(readOnly = true)
    public List<StateSummaryResponse> listStates() {
        return pickupLocationService.getStates();
    }

    @Override
    @Transactional(readOnly = true)
    public List<CitySummaryResponse> listCitiesByState(String state) {
        return pickupLocationService.getCities(state);
    }

    @Override
    @Transactional(readOnly = true)
    public List<PickupLocationResponse> listActiveHubs(String state, String city, String category) {
        List<PickupLocationResponse> hubs = pickupLocationService.getLocations(state, city, false);
        String cleanCategory = normalizeOptional(category);
        if (cleanCategory == null || "all".equalsIgnoreCase(cleanCategory)) {
            return hubs;
        }
        String targetCategory = cleanCategory.toLowerCase(Locale.ROOT);
        return hubs.stream()
                .filter(h -> h.availableVehicleCategories() != null && h.availableVehicleCategories().stream()
                        .anyMatch(cat -> cat.equalsIgnoreCase(targetCategory)))
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<PickupLocationResponse> listAllHubsForAdmin(String state, String city) {
        return adminLocationService.listAll(state, city);
    }

    @Override
    @Transactional(readOnly = true)
    public List<PickupLocationResponse> searchHubs(String city) {
        return searchHubs(city, null, null);
    }

    @Override
    @Transactional(readOnly = true)
    public List<PickupLocationResponse> searchHubs(String city, String state) {
        return searchHubs(city, state, null);
    }

    @Override
    @Transactional(readOnly = true)
    public List<PickupLocationResponse> searchHubs(String city, String state, String pincode) {
        String cleanCity = normalizeOptional(city);
        String cleanState = normalizeOptional(state);
        String cleanPincode = normalizeOptional(pincode);

        if (cleanPincode != null && !cleanPincode.matches("^[1-9][0-9]{5}$")) {
            throw new InvalidHubException("PIN code must be a valid 6-digit Indian postal code.");
        }

        return pickupLocationRepository
                .findActiveByCityStateAndPincode(cleanCity, cleanState, cleanPincode)
                .stream()
                .map(loc -> pickupLocationService.toLocationResponse(loc, false))
                .sorted(Comparator
                        .comparing(PickupLocationResponse::state, String.CASE_INSENSITIVE_ORDER)
                        .thenComparing(PickupLocationResponse::city, String.CASE_INSENSITIVE_ORDER)
                        .thenComparing(PickupLocationResponse::branchName, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public LocationSearchResponse searchByKeyword(String keyword) {
        return pickupLocationService.searchLocations(keyword);
    }

    @Override
    @Transactional(readOnly = true)
    public PickupLocationResponse getHubById(String id, boolean isAdmin) {
        PickupLocation hub = pickupLocationRepository.findByLocationId(id)
                .orElseThrow(() -> new HubNotFoundException("Pickup hub not found: " + id));
        if ((!hub.isActive() || hub.isArchived()) && !isAdmin) {
            throw new HubInactiveException("This pickup hub is currently inactive and unavailable to customers.");
        }
        return pickupLocationService.toLocationResponse(hub, isAdmin);
    }

    @Override
    @Transactional(readOnly = true)
    public List<PickupLocationResponse> getNearbyHubs(Double latitude, Double longitude, Double radiusKm) {
        if (latitude == null || longitude == null) {
            throw new InvalidHubException("Both latitude and longitude are required to search nearby hubs.");
        }
        return pickupLocationService.getLocations(null, null, false, latitude, longitude, radiusKm, "distance");
    }

    @Override
    @Transactional(readOnly = true)
    public LocationAvailableVehiclesResponse getAvailableVehiclesAtHub(
            String id,
            Instant pickupAt,
            Instant returnAt,
            boolean isAdmin
    ) {
        return pickupLocationService.getAvailableVehiclesAtLocation(id, pickupAt, returnAt, isAdmin);
    }

    @Override
    public PickupLocationResponse createHub(LocationUpsertRequest request) {
        return adminLocationService.createLocation(request);
    }

    @Override
    public PickupLocationResponse updateHub(String id, LocationUpsertRequest request) {
        return adminLocationService.updateLocation(id, request);
    }

    @Override
    public PickupLocationResponse updateHubStatus(String id, boolean isActive) {
        return adminLocationService.updateStatus(id, isActive);
    }

    @Override
    public Map<String, Object> deleteOrArchiveHub(String id) {
        return adminLocationService.deleteOrArchive(id);
    }

    @Override
    public List<AvailableVehicleResponse> assignVehiclesToHub(String hubId, HubVehicleAssignRequest request) {
        PickupLocation hub = pickupLocationRepository.findByLocationId(hubId)
                .orElseThrow(() -> new HubNotFoundException("Pickup hub not found: " + hubId));
        if (!hub.isActive() || hub.isArchived()) {
            throw new HubInactiveException("Cannot assign vehicles to an inactive or archived hub.");
        }

        List<String> requestedIds = request.vehicleIds() == null ? List.of() : request.vehicleIds().stream()
                .map(String::trim)
                .filter(id -> !id.isEmpty())
                .distinct()
                .toList();
        if (requestedIds.isEmpty()) {
            throw new InvalidHubException("At least one valid vehicle ID must be specified.");
        }

        List<Vehicle> requestedVehicles = vehicleRepository.findAllById(requestedIds);
        if (requestedVehicles.size() != requestedIds.size()) {
            throw new InvalidHubException("One or more specified vehicles do not exist.");
        }

        Set<String> targetSet = new LinkedHashSet<>(requestedIds);
        if (Boolean.TRUE.equals(request.replaceExisting())) {
            List<Vehicle> currentlyAssigned = vehicleRepository.findAllAssignedToLocation(hubId);
            for (Vehicle v : currentlyAssigned) {
                if (!targetSet.contains(v.getId()) && !hubId.equals(v.getLocationId())) {
                    v.getSupportedLocations().removeIf(loc -> hubId.equals(loc.getLocationId()));
                    vehicleRepository.save(v);
                }
            }
        }

        for (Vehicle vehicle : requestedVehicles) {
            vehicle.getSupportedLocations().add(hub);
            vehicleRepository.save(vehicle);
        }

        Set<String> categorySet = Arrays.stream(hub.getAvailableVehicleCategories().split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .collect(Collectors.toCollection(LinkedHashSet::new));
        for (Vehicle vehicle : requestedVehicles) {
            if (vehicle.getCategorySlug() != null && !vehicle.getCategorySlug().isBlank()) {
                categorySet.add(vehicle.getCategorySlug().trim());
            }
        }
        hub.setAvailableVehicleCategories(String.join(",", categorySet));
        pickupLocationRepository.saveAndFlush(hub);

        return vehicleRepository.findAllAssignedToLocation(hubId).stream()
                .map(AvailableVehicleResponse::from)
                .toList();
    }

    @Override
    public VehicleTransferResponse transferVehicleBetweenHubs(VehicleTransferRequest request, String adminId) {
        String vehicleId = request.vehicleId().trim();
        String toHubId = request.toHubId().trim();

        Vehicle vehicle = vehicleRepository.findById(vehicleId)
                .orElseThrow(() -> new InvalidHubException("Vehicle not found: " + vehicleId));

        PickupLocation toHub = pickupLocationRepository.findByLocationId(toHubId)
                .orElseThrow(() -> new HubNotFoundException("Destination hub not found: " + toHubId));

        if (!toHub.isActive() || toHub.isArchived()) {
            throw new HubInactiveException("Destination hub is inactive and cannot receive fleet transfers.");
        }

        String fromHubId = normalizeOptional(request.fromHubId());
        if (fromHubId == null) {
            fromHubId = vehicle.getLocationId();
        }
        if (fromHubId != null && fromHubId.equals(toHubId)) {
            throw new DuplicateHubException("Source and destination hubs must be different for a fleet transfer.");
        }

        PickupLocation fromHub = fromHubId != null
                ? pickupLocationRepository.findByLocationId(fromHubId).orElse(null)
                : null;

        // Reassign primary home hub and update supported locations cleanly
        if (fromHub != null) {
            String sourceId = fromHub.getLocationId();
            vehicle.getSupportedLocations().removeIf(loc -> sourceId.equals(loc.getLocationId()));
        }
        vehicle.setLocationId(toHub.getLocationId());
        vehicle.setHomeLocation(toHub);
        vehicle.getSupportedLocations().add(toHub);
        vehicleRepository.save(vehicle);

        // Ensure destination hub lists the transferred vehicle's category
        if (vehicle.getCategorySlug() != null && !vehicle.getCategorySlug().isBlank()) {
            Set<String> cats = Arrays.stream(toHub.getAvailableVehicleCategories().split(","))
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .collect(Collectors.toCollection(LinkedHashSet::new));
            if (cats.add(vehicle.getCategorySlug().trim())) {
                toHub.setAvailableVehicleCategories(String.join(",", cats));
                pickupLocationRepository.save(toHub);
            }
        }

        VehicleTransferLog log = new VehicleTransferLog();
        log.setVehicleId(vehicle.getId());
        log.setVehicleName(vehicle.getName());
        log.setRegistrationNumber(vehicle.getRegistrationNumber());
        log.setFromLocationId(fromHub != null ? fromHub.getLocationId() : fromHubId);
        log.setFromHubName(fromHub != null ? fromHub.getBranchName() : (fromHubId != null ? fromHubId : "Unassigned"));
        log.setToLocationId(toHub.getLocationId());
        log.setToHubName(toHub.getBranchName());
        log.setTransferredByAdminId(adminId);
        log.setReason(normalizeOptional(request.reason()) != null
                ? request.reason().trim()
                : "Admin fleet rebalancing");
        log.setTransferredAt(Instant.now());

        VehicleTransferLog savedLog = transferLogRepository.saveAndFlush(log);
        return VehicleTransferResponse.from(savedLog);
    }

    @Override
    @Transactional(readOnly = true)
    public List<VehicleTransferResponse> getTransferHistory(String hubId, String vehicleId) {
        String cleanHubId = normalizeOptional(hubId);
        String cleanVehicleId = normalizeOptional(vehicleId);

        List<VehicleTransferLog> logs;
        if (cleanVehicleId != null) {
            logs = transferLogRepository.findByVehicleIdOrderByTransferredAtDesc(cleanVehicleId);
        } else if (cleanHubId != null) {
            logs = transferLogRepository.findByFromLocationIdOrToLocationIdOrderByTransferredAtDesc(cleanHubId, cleanHubId);
        } else {
            logs = transferLogRepository.findAllByOrderByTransferredAtDesc();
        }
        return logs.stream().map(VehicleTransferResponse::from).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<HubBookingSummaryResponse> getHubBookings(String hubId) {
        pickupLocationRepository.findByLocationId(hubId)
                .orElseThrow(() -> new HubNotFoundException("Pickup hub not found: " + hubId));
        List<Booking> bookings =
                bookingRepository.findByPickupLocationIdOrReturnLocationIdOrderByCreatedAtDesc(hubId, hubId);
        return bookings.stream().map(HubBookingSummaryResponse::from).toList();
    }

    private static String normalizeOptional(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
