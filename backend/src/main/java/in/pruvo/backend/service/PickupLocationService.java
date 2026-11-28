package in.pruvo.backend.service;

import in.pruvo.backend.common.ApiException;
import in.pruvo.backend.dto.location.AvailableVehicleResponse;
import in.pruvo.backend.dto.location.CitySummaryResponse;
import in.pruvo.backend.dto.location.LocationAvailableVehiclesResponse;
import in.pruvo.backend.dto.location.LocationSearchResponse;
import in.pruvo.backend.dto.location.PickupLocationResponse;
import in.pruvo.backend.dto.location.StateSummaryResponse;
import in.pruvo.backend.model.BookingStatus;
import in.pruvo.backend.model.IndianCity;
import in.pruvo.backend.model.IndianState;
import in.pruvo.backend.model.PickupLocation;
import in.pruvo.backend.model.Vehicle;
import in.pruvo.backend.model.VehicleStatus;
import in.pruvo.backend.repository.BookingRepository;
import in.pruvo.backend.repository.IndianCityRepository;
import in.pruvo.backend.repository.IndianStateRepository;
import in.pruvo.backend.repository.PickupLocationRepository;
import in.pruvo.backend.repository.VehicleRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
@Transactional(readOnly = true)
public class PickupLocationService {

    private static final Set<VehicleStatus> EXCLUDED_OPERATIONAL_STATUSES =
            EnumSet.of(VehicleStatus.INACTIVE, VehicleStatus.MAINTENANCE);

    private static final Set<BookingStatus> BLOCKING_BOOKING_STATUSES = EnumSet.of(
            BookingStatus.PENDING,
            BookingStatus.APPROVED,
            BookingStatus.PICKUP_CONFIRMED,
            BookingStatus.ACTIVE,
            BookingStatus.RETURNED
    );

    private final IndianStateRepository stateRepository;
    private final IndianCityRepository cityRepository;
    private final PickupLocationRepository pickupLocationRepository;
    private final VehicleRepository vehicleRepository;
    private final BookingRepository bookingRepository;

    public PickupLocationService(
            IndianStateRepository stateRepository,
            IndianCityRepository cityRepository,
            PickupLocationRepository pickupLocationRepository,
            VehicleRepository vehicleRepository,
            BookingRepository bookingRepository
    ) {
        this.stateRepository = stateRepository;
        this.cityRepository = cityRepository;
        this.pickupLocationRepository = pickupLocationRepository;
        this.vehicleRepository = vehicleRepository;
        this.bookingRepository = bookingRepository;
    }

    public List<StateSummaryResponse> getStates() {
        List<IndianState> states = stateRepository.findAllByOrderByNameAsc();
        List<PickupLocation> activeBranches = pickupLocationRepository.findByActiveStatus(true);

        Map<String, List<PickupLocation>> branchesByState = new HashMap<>();
        for (PickupLocation branch : activeBranches) {
            String key = branch.getState().trim().toLowerCase(Locale.ROOT);
            branchesByState.computeIfAbsent(key, k -> new ArrayList<>()).add(branch);
        }

        return states.stream()
                .map(st -> {
                    List<PickupLocation> stateBranches =
                            branchesByState.getOrDefault(st.getName().trim().toLowerCase(Locale.ROOT), List.of());
                    Set<String> availableVehicleIds = new HashSet<>();
                    for (PickupLocation branch : stateBranches) {
                        for (Vehicle v : vehicleRepository.findByLocationAndStatus(
                                branch.getLocationId(), VehicleStatus.AVAILABLE)) {
                            availableVehicleIds.add(v.getId());
                        }
                    }
                    return new StateSummaryResponse(
                            st.getCode(),
                            st.getName(),
                            st.isUnionTerritory(),
                            stateBranches.size(),
                            availableVehicleIds.size(),
                            !stateBranches.isEmpty()
                    );
                })
                .toList();
    }

    public List<String> getActiveStateNames() {
        return pickupLocationRepository.findDistinctActiveStates();
    }

    public List<CitySummaryResponse> getCities(String state) {
        String normalizedState = normalizeOptional(state);
        List<IndianCity> cities;
        if (normalizedState != null) {
            IndianState resolvedState = stateRepository.findByNameIgnoreCase(normalizedState)
                    .or(() -> stateRepository.findByCodeIgnoreCase(normalizedState))
                    .orElseThrow(() -> new ApiException(
                            HttpStatus.NOT_FOUND,
                            "Indian State or Union Territory not found: " + normalizedState
                    ));
            cities = cityRepository.findByStateNameIgnoreCaseOrderByCityNameAsc(resolvedState.getName());
            normalizedState = resolvedState.getName();
        } else {
            cities = cityRepository.findAllByOrderByStateNameAscCityNameAsc();
        }

        List<PickupLocation> activeBranches = normalizedState != null
                ? pickupLocationRepository.findActiveByState(normalizedState)
                : pickupLocationRepository.findByActiveStatus(true);

        Map<String, List<PickupLocation>> branchesByCityKey = new HashMap<>();
        for (PickupLocation branch : activeBranches) {
            String cityKey = buildCityKey(branch.getState(), branch.getCity());
            branchesByCityKey.computeIfAbsent(cityKey, k -> new ArrayList<>()).add(branch);
        }

        return cities.stream()
                .map(city -> toCitySummary(
                        city,
                        branchesByCityKey.getOrDefault(buildCityKey(city.getStateName(), city.getCityName()), List.of())
                ))
                .toList();
    }

    public List<String> getActiveCityNamesByState(String state) {
        String resolvedState = resolveStateNameIfKnown(normalizeOptional(state));
        if (resolvedState == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "State parameter is required.");
        }
        return pickupLocationRepository.findDistinctActiveCitiesByState(resolvedState);
    }

    public List<PickupLocationResponse> getLocations(String state, String city, boolean includeInactive) {
        return getLocations(state, city, includeInactive, null, null, null, null);
    }

    public List<PickupLocationResponse> getLocations(
            String state,
            String city,
            boolean includeInactive,
            Double userLat,
            Double userLng,
            Double radiusKm,
            String sort
    ) {
        validateGeoParameters(userLat, userLng, radiusKm, sort);

        String normalizedState = resolveStateNameIfKnown(normalizeOptional(state));
        String normalizedCity = normalizeOptional(city);

        List<PickupLocation> branches;
        if (includeInactive) {
            branches = pickupLocationRepository.findAllForAdminFiltered(normalizedState, normalizedCity);
        } else if (normalizedState != null && normalizedCity != null) {
            branches = pickupLocationRepository.findActiveByStateAndCity(normalizedState, normalizedCity);
        } else if (normalizedState != null) {
            branches = pickupLocationRepository.findActiveByState(normalizedState);
        } else if (normalizedCity != null) {
            branches = pickupLocationRepository.findActiveByCity(normalizedCity);
        } else {
            branches = pickupLocationRepository.findByActiveStatus(true);
        }

        boolean hasUserCoords = userLat != null && userLng != null;
        boolean sortByDistance = hasUserCoords && (sort == null || sort.isBlank() || "distance".equalsIgnoreCase(sort.trim()));

        List<PickupLocationResponse> responses = branches.stream()
                .map(loc -> {
                    Double distanceKm = hasUserCoords
                            ? computeDistanceKm(userLat, userLng, loc.getLatitude(), loc.getLongitude())
                            : null;
                    return toLocationResponse(loc, includeInactive, distanceKm);
                })
                .filter(dto -> radiusKm == null || (dto.distanceKm() != null && dto.distanceKm() <= radiusKm))
                .toList();

        if (!sortByDistance) {
            return responses;
        }

        return responses.stream()
                .sorted(Comparator
                        .comparing(PickupLocationResponse::distanceKm, Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparing(PickupLocationResponse::state, String.CASE_INSENSITIVE_ORDER)
                        .thenComparing(PickupLocationResponse::city, String.CASE_INSENSITIVE_ORDER)
                        .thenComparing(PickupLocationResponse::branchName, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    public List<PickupLocationResponse> getLocationsByActiveStatus(boolean active, boolean includeBookingCount) {
        return pickupLocationRepository.findByActiveStatus(active).stream()
                .map(loc -> toLocationResponse(loc, includeBookingCount))
                .toList();
    }

    public LocationSearchResponse searchLocations(String keyword) {
        String cleanKeyword = keyword == null ? "" : keyword.trim();
        if (cleanKeyword.isEmpty()) {
            List<PickupLocationResponse> activeBranches = getLocations(null, null, false);
            return new LocationSearchResponse("", activeBranches, List.of(), activeBranches.size(), 0);
        }

        List<PickupLocation> matchingBranches = pickupLocationRepository.searchActiveByKeyword(cleanKeyword);
        List<PickupLocationResponse> branchDtos = matchingBranches.stream()
                .map(loc -> toLocationResponse(loc, false))
                .toList();

        List<PickupLocation> allActive = pickupLocationRepository.findByActiveStatus(true);
        Map<String, List<PickupLocation>> branchesByCityKey = new HashMap<>();
        for (PickupLocation branch : allActive) {
            branchesByCityKey
                    .computeIfAbsent(buildCityKey(branch.getState(), branch.getCity()), k -> new ArrayList<>())
                    .add(branch);
        }

        List<CitySummaryResponse> cityDtos = cityRepository.searchByKeyword(cleanKeyword).stream()
                .map(city -> toCitySummary(
                        city,
                        branchesByCityKey.getOrDefault(buildCityKey(city.getStateName(), city.getCityName()), List.of())
                ))
                .toList();

        return new LocationSearchResponse(cleanKeyword, branchDtos, cityDtos, branchDtos.size(), cityDtos.size());
    }

    public PickupLocationResponse getLocationById(String locationId, boolean isAdmin) {
        PickupLocation location = pickupLocationRepository.findByLocationId(locationId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Pickup location not found."));

        if ((!location.isActive() || location.isArchived()) && !isAdmin) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "This pickup branch is inactive and restricted to administrators."
            );
        }

        return toLocationResponse(location, isAdmin);
    }

    public LocationAvailableVehiclesResponse getAvailableVehiclesAtLocation(
            String locationId,
            Instant pickupAt,
            Instant returnAt,
            boolean isAdmin
    ) {
        PickupLocation location = pickupLocationRepository.findByLocationId(locationId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Pickup location not found."));

        if ((!location.isActive() || location.isArchived()) && !isAdmin) {
            throw new ApiException(
                    HttpStatus.FORBIDDEN,
                    "This pickup branch is currently inactive and unavailable for customer bookings."
            );
        }

        if ((pickupAt != null && returnAt == null) || (pickupAt == null && returnAt != null)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Both pickupAt and returnAt must be supplied together.");
        }
        if (pickupAt != null && !returnAt.isAfter(pickupAt)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Return date/time must be after pickup date/time.");
        }

        PickupLocationResponse locationDto = toLocationResponse(location, isAdmin);
        if (!location.isActive() || location.isArchived()) {
            return new LocationAvailableVehiclesResponse(
                    locationDto,
                    pickupAt,
                    returnAt,
                    0,
                    List.of(),
                    "This pickup branch is currently inactive or archived."
            );
        }

        List<Vehicle> eligiblePool = pickupAt != null
                ? vehicleRepository.findByLocationAndStatusNotIn(locationId, EXCLUDED_OPERATIONAL_STATUSES)
                : vehicleRepository.findByLocationAndStatus(locationId, VehicleStatus.AVAILABLE);

        List<Vehicle> availableVehicles;
        if (pickupAt != null && !eligiblePool.isEmpty()) {
            List<String> poolIds = eligiblePool.stream().map(Vehicle::getId).toList();
            Set<String> blockedIds = new HashSet<>(
                    bookingRepository.findOverlappingVehicleIds(poolIds, BLOCKING_BOOKING_STATUSES, pickupAt, returnAt)
            );
            availableVehicles = eligiblePool.stream()
                    .filter(v -> v.getStatus() == VehicleStatus.AVAILABLE && !blockedIds.contains(v.getId()))
                    .toList();
        } else {
            availableVehicles = eligiblePool;
        }

        List<AvailableVehicleResponse> vehicleDtos = availableVehicles.stream()
                .map(AvailableVehicleResponse::from)
                .toList();

        String message = vehicleDtos.isEmpty()
                ? "No vehicles are currently available at " + location.getBranchName()
                        + " for the selected rental period."
                : vehicleDtos.size() + " vehicle(s) available at " + location.getBranchName() + ".";

        return new LocationAvailableVehiclesResponse(
                locationDto,
                pickupAt,
                returnAt,
                vehicleDtos.size(),
                vehicleDtos,
                message
        );
    }

    public PickupLocationResponse toLocationResponse(PickupLocation location, boolean includeBookingCount) {
        return toLocationResponse(location, includeBookingCount, null);
    }

    public PickupLocationResponse toLocationResponse(
            PickupLocation location,
            boolean includeBookingCount,
            Double distanceKm
    ) {
        long operationalCount = vehicleRepository
                .findByLocationAndStatusNotIn(location.getLocationId(), EXCLUDED_OPERATIONAL_STATUSES)
                .size();
        long availableCount = location.isActive() && !location.isArchived()
                ? vehicleRepository.findByLocationAndStatus(location.getLocationId(), VehicleStatus.AVAILABLE).size()
                : 0L;
        long bookingCount = includeBookingCount
                ? bookingRepository.countByPickupLocationIdOrReturnLocationId(
                        location.getLocationId(), location.getLocationId())
                : 0L;
        return PickupLocationResponse.from(location, operationalCount, availableCount, bookingCount, distanceKm);
    }

    private CitySummaryResponse toCitySummary(IndianCity city, List<PickupLocation> cityBranches) {
        Set<String> availableVehicleIds = new HashSet<>();
        for (PickupLocation branch : cityBranches) {
            for (Vehicle v : vehicleRepository.findByLocationAndStatus(branch.getLocationId(), VehicleStatus.AVAILABLE)) {
                availableVehicleIds.add(v.getId());
            }
        }
        return new CitySummaryResponse(
                city.getId(),
                city.getStateName(),
                city.getCityName(),
                city.isMajor(),
                true,
                cityBranches.size(),
                !cityBranches.isEmpty(),
                availableVehicleIds.size()
        );
    }

    private String resolveStateNameIfKnown(String stateInput) {
        if (stateInput == null) {
            return null;
        }
        return stateRepository.findByNameIgnoreCase(stateInput)
                .or(() -> stateRepository.findByCodeIgnoreCase(stateInput))
                .map(IndianState::getName)
                .orElse(stateInput);
    }

    private static String normalizeOptional(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private static String buildCityKey(String state, String city) {
        return state.trim().toLowerCase(Locale.ROOT) + "::" + city.trim().toLowerCase(Locale.ROOT);
    }

    private static void validateGeoParameters(Double lat, Double lng, Double radiusKm, String sort) {
        if ((lat != null && lng == null) || (lat == null && lng != null)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Both lat and lng must be provided together.");
        }
        if (lat != null) {
            if (!Double.isFinite(lat) || lat < -90.0 || lat > 90.0) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Latitude must be between -90 and 90.");
            }
            if (!Double.isFinite(lng) || lng < -180.0 || lng > 180.0) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "Longitude must be between -180 and 180.");
            }
        }
        if (radiusKm != null && (!Double.isFinite(radiusKm) || radiusKm <= 0.0)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "radiusKm must be a positive number.");
        }
        if ("distance".equalsIgnoreCase(sort != null ? sort.trim() : "") && lat == null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "lat and lng are required when sorting by distance.");
        }
    }

    public static Double computeDistanceKm(Double lat1, Double lng1, Double lat2, Double lng2) {
        if (lat1 == null || lng1 == null || lat2 == null || lng2 == null) {
            return null;
        }
        if (!Double.isFinite(lat1) || !Double.isFinite(lng1) || !Double.isFinite(lat2) || !Double.isFinite(lng2)) {
            return null;
        }
        final double earthRadiusKm = 6371.0;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLng = Math.toRadians(lng2 - lng1);
        double a = Math.sin(dLat / 2.0) * Math.sin(dLat / 2.0)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLng / 2.0) * Math.sin(dLng / 2.0);
        double c = 2.0 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0.0, 1.0 - a)));
        return Math.round(earthRadiusKm * c * 10.0) / 10.0;
    }
}
