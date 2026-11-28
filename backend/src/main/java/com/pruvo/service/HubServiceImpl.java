package com.pruvo.service;

import in.pruvo.backend.common.HubInactiveException;
import in.pruvo.backend.common.HubNotFoundException;
import in.pruvo.backend.common.InvalidHubException;
import in.pruvo.backend.dto.location.LocationSearchResponse;
import in.pruvo.backend.dto.location.PickupLocationResponse;
import in.pruvo.backend.model.IndianState;
import in.pruvo.backend.model.PickupLocation;
import in.pruvo.backend.repository.IndianStateRepository;
import in.pruvo.backend.repository.PickupLocationRepository;
import in.pruvo.backend.service.PickupLocationService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

/**
 * Business logic implementation for {@link HubService} in {@code com.pruvo.service}.
 * Executes database-backed hub searches via Spring Data JPA repositories and
 * enforces Indian PIN code, State/UT resolution, coordinate validity, and active-hub rules.
 */
@Service("comPruvoHubService")
@Transactional(readOnly = true)
public class HubServiceImpl implements HubService {

    private static final String INDIAN_PINCODE_REGEX = "^[1-9][0-9]{5}$";

    private static final Comparator<PickupLocationResponse> HUB_DEFAULT_ORDER = Comparator
            .comparing(PickupLocationResponse::state, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER))
            .thenComparing(PickupLocationResponse::city, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER))
            .thenComparing(PickupLocationResponse::branchName, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER));

    private final PickupLocationRepository pickupLocationRepository;
    private final IndianStateRepository indianStateRepository;
    private final PickupLocationService pickupLocationService;

    public HubServiceImpl(
            PickupLocationRepository pickupLocationRepository,
            IndianStateRepository indianStateRepository,
            PickupLocationService pickupLocationService
    ) {
        this.pickupLocationRepository = Objects.requireNonNull(
                pickupLocationRepository, "pickupLocationRepository must not be null");
        this.indianStateRepository = Objects.requireNonNull(
                indianStateRepository, "indianStateRepository must not be null");
        this.pickupLocationService = Objects.requireNonNull(
                pickupLocationService, "pickupLocationService must not be null");
    }

    @Override
    public List<PickupLocationResponse> searchHubs(String city) {
        String cleanCity = normalizeOptional(city);
        if (cleanCity == null) {
            throw new InvalidHubException("City name is required when searching hubs by city.");
        }
        return pickupLocationRepository.findActiveByCity(cleanCity).stream()
                .map(loc -> pickupLocationService.toLocationResponse(loc, false))
                .sorted(HUB_DEFAULT_ORDER)
                .toList();
    }

    @Override
    public List<PickupLocationResponse> searchHubs(String city, String state) {
        return searchHubs(city, state, null);
    }

    @Override
    public List<PickupLocationResponse> searchHubs(String city, String state, String pincode) {
        String cleanCity = normalizeOptional(city);
        String resolvedState = resolveStateFilter(normalizeOptional(state));
        String cleanPincode = normalizeOptional(pincode);

        if (cleanPincode != null && !cleanPincode.matches(INDIAN_PINCODE_REGEX)) {
            throw new InvalidHubException("PIN code must be a valid 6-digit Indian postal code.");
        }

        return pickupLocationRepository
                .findActiveByCityStateAndPincode(cleanCity, resolvedState, cleanPincode)
                .stream()
                .map(loc -> pickupLocationService.toLocationResponse(loc, false))
                .sorted(HUB_DEFAULT_ORDER)
                .toList();
    }

    @Override
    public List<PickupLocationResponse> searchHubs(
            String city,
            String state,
            String pincode,
            String vehicleCategory
    ) {
        List<PickupLocationResponse> baseMatches = searchHubs(city, state, pincode);
        String cleanCategory = normalizeOptional(vehicleCategory);
        if (cleanCategory == null || "all".equalsIgnoreCase(cleanCategory)) {
            return baseMatches;
        }

        String targetCategory = cleanCategory.toLowerCase(Locale.ROOT);
        return baseMatches.stream()
                .filter(hub -> hub.availableVehicleCategories() != null
                        && hub.availableVehicleCategories().stream()
                                .anyMatch(cat -> cat != null && cat.trim().equalsIgnoreCase(targetCategory)))
                .toList();
    }

    @Override
    public List<PickupLocationResponse> searchHubs(double latitude, double longitude, double radiusKm) {
        if (!Double.isFinite(latitude) || latitude < -90.0 || latitude > 90.0) {
            throw new InvalidHubException("Latitude must be between -90 and 90 degrees.");
        }
        if (!Double.isFinite(longitude) || longitude < -180.0 || longitude > 180.0) {
            throw new InvalidHubException("Longitude must be between -180 and 180 degrees.");
        }
        if (!Double.isFinite(radiusKm) || radiusKm <= 0.0) {
            throw new InvalidHubException("Search radius (km) must be greater than zero.");
        }

        // Only evaluate hubs that already have valid stored database coordinates; never fabricate coordinates.
        return pickupLocationRepository.findByActiveStatus(true).stream()
                .filter(loc -> hasValidCoordinates(loc.getLatitude(), loc.getLongitude()))
                .map(loc -> {
                    Double distanceKm = PickupLocationService.computeDistanceKm(
                            latitude, longitude, loc.getLatitude(), loc.getLongitude());
                    return pickupLocationService.toLocationResponse(loc, false, distanceKm);
                })
                .filter(dto -> dto.distanceKm() != null && dto.distanceKm() <= radiusKm)
                .sorted(Comparator
                        .comparing(PickupLocationResponse::distanceKm, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(HUB_DEFAULT_ORDER))
                .toList();
    }

    @Override
    public LocationSearchResponse searchHubsByKeyword(String keyword) {
        return pickupLocationService.searchLocations(keyword);
    }

    @Override
    public PickupLocationResponse getHubById(String hubId, boolean isAdmin) {
        String cleanHubId = normalizeOptional(hubId);
        if (cleanHubId == null) {
            throw new InvalidHubException("Hub identifier must not be blank.");
        }

        PickupLocation hub = pickupLocationRepository.findByLocationId(cleanHubId)
                .orElseThrow(() -> new HubNotFoundException("Pickup hub not found: " + cleanHubId));

        if ((!hub.isActive() || hub.isArchived()) && !isAdmin) {
            throw new HubInactiveException("This pickup hub is currently inactive and unavailable to customers.");
        }
        return pickupLocationService.toLocationResponse(hub, isAdmin);
    }

    @Override
    public List<PickupLocationResponse> listAllActiveHubs() {
        return pickupLocationRepository.findByActiveStatus(true).stream()
                .map(loc -> pickupLocationService.toLocationResponse(loc, false))
                .sorted(HUB_DEFAULT_ORDER)
                .toList();
    }

    private String resolveStateFilter(String stateInput) {
        if (stateInput == null) {
            return null;
        }
        return indianStateRepository.findByNameIgnoreCase(stateInput)
                .or(() -> indianStateRepository.findByCodeIgnoreCase(stateInput))
                .map(IndianState::getName)
                .orElse(stateInput);
    }

    private static boolean hasValidCoordinates(Double latitude, Double longitude) {
        return latitude != null
                && longitude != null
                && Double.isFinite(latitude)
                && Double.isFinite(longitude)
                && latitude >= -90.0
                && latitude <= 90.0
                && longitude >= -180.0
                && longitude <= 180.0;
    }

    private static String normalizeOptional(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
