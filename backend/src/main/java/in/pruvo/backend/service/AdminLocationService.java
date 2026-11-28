package in.pruvo.backend.service;

import in.pruvo.backend.common.DuplicateHubException;
import in.pruvo.backend.common.HubNotFoundException;
import in.pruvo.backend.common.InvalidHubException;
import in.pruvo.backend.dto.location.CityCreateRequest;
import in.pruvo.backend.dto.location.CitySummaryResponse;
import in.pruvo.backend.dto.location.LocationUpsertRequest;
import in.pruvo.backend.dto.location.PickupLocationResponse;
import in.pruvo.backend.model.IndianCity;
import in.pruvo.backend.model.IndianState;
import in.pruvo.backend.model.PickupLocation;
import in.pruvo.backend.model.Vehicle;
import in.pruvo.backend.repository.BookingRepository;
import in.pruvo.backend.repository.IndianCityRepository;
import in.pruvo.backend.repository.IndianStateRepository;
import in.pruvo.backend.repository.PickupLocationRepository;
import in.pruvo.backend.repository.VehicleRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalTime;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Service
@Transactional
public class AdminLocationService {

    private final IndianStateRepository stateRepository;
    private final IndianCityRepository cityRepository;
    private final PickupLocationRepository locationRepository;
    private final VehicleRepository vehicleRepository;
    private final BookingRepository bookingRepository;
    private final PickupLocationService pickupLocationService;

    public AdminLocationService(
            IndianStateRepository stateRepository,
            IndianCityRepository cityRepository,
            PickupLocationRepository locationRepository,
            VehicleRepository vehicleRepository,
            BookingRepository bookingRepository,
            PickupLocationService pickupLocationService
    ) {
        this.stateRepository = stateRepository;
        this.cityRepository = cityRepository;
        this.locationRepository = locationRepository;
        this.vehicleRepository = vehicleRepository;
        this.bookingRepository = bookingRepository;
        this.pickupLocationService = pickupLocationService;
    }

    @Transactional(readOnly = true)
    public List<PickupLocationResponse> listAll(String state, String city) {
        return pickupLocationService.getLocations(state, city, true);
    }

    public CitySummaryResponse createSupportedCity(CityCreateRequest request) {
        IndianState resolvedState = resolveValidState(request.state());
        String cleanCity = request.city().trim();
        IndianCity saved = cityRepository.findByStateNameIgnoreCaseAndCityNameIgnoreCase(resolvedState.getName(), cleanCity)
                .orElseGet(() -> {
                    IndianCity city = new IndianCity();
                    city.setStateName(resolvedState.getName());
                    city.setCityName(cleanCity);
                    city.setMajor(Boolean.TRUE.equals(request.major()));
                    return cityRepository.save(city);
                });
        List<PickupLocation> activeBranches =
                locationRepository.findActiveByStateAndCity(resolvedState.getName(), saved.getCityName());
        return new CitySummaryResponse(
                saved.getId(),
                saved.getStateName(),
                saved.getCityName(),
                saved.isMajor(),
                true,
                activeBranches.size(),
                !activeBranches.isEmpty(),
                0L
        );
    }

    public PickupLocationResponse createLocation(LocationUpsertRequest request) {
        IndianState resolvedState = resolveValidState(request.state());
        String cleanCity = request.city().trim();
        String cleanBranch = request.branchName().trim();
        validateOperatingHours(request.openingTime(), request.closingTime());

        if (locationRepository.existsByBranchNameIgnoreCaseAndCityIgnoreCase(cleanBranch, cleanCity)) {
            throw new DuplicateHubException(
                    "A pickup branch named \"" + cleanBranch + "\" already exists in " + cleanCity + "."
            );
        }

        String requestedCode = normalizeHubCode(request.hubCode());
        if (requestedCode != null && locationRepository.existsByHubCodeIgnoreCase(requestedCode)) {
            throw new DuplicateHubException(
                    "Hub code \"" + requestedCode + "\" is already assigned to another PRUVO hub."
            );
        }

        ensureCityRegistered(resolvedState.getName(), cleanCity);

        PickupLocation entity = new PickupLocation();
        applyFields(entity, resolvedState.getName(), cleanCity, request);
        entity.setActive(request.isActive() == null || request.isActive());
        entity.setDemo(Boolean.TRUE.equals(request.isDemo()));
        entity.setArchived(false);

        PickupLocation saved = locationRepository.saveAndFlush(entity);
        syncAssignedVehicles(saved, request.vehicleIds());
        return pickupLocationService.toLocationResponse(saved, true);
    }

    public PickupLocationResponse updateLocation(String locationId, LocationUpsertRequest request) {
        PickupLocation existing = locationRepository.findByLocationId(locationId)
                .orElseThrow(() -> new HubNotFoundException("Pickup location not found."));

        IndianState resolvedState = resolveValidState(request.state());
        String cleanCity = request.city().trim();
        String cleanBranch = request.branchName().trim();
        validateOperatingHours(request.openingTime(), request.closingTime());

        if (locationRepository.existsByBranchNameIgnoreCaseAndCityIgnoreCaseAndLocationIdNot(
                cleanBranch, cleanCity, locationId)) {
            throw new DuplicateHubException(
                    "Another pickup branch named \"" + cleanBranch + "\" already exists in " + cleanCity + "."
            );
        }

        String requestedCode = normalizeHubCode(request.hubCode());
        if (requestedCode != null && locationRepository.existsByHubCodeIgnoreCaseAndLocationIdNot(requestedCode, locationId)) {
            throw new DuplicateHubException(
                    "Hub code \"" + requestedCode + "\" is already assigned to another PRUVO hub."
            );
        }

        ensureCityRegistered(resolvedState.getName(), cleanCity);

        applyFields(existing, resolvedState.getName(), cleanCity, request);
        if (request.isActive() != null) {
            existing.setActive(request.isActive());
            if (request.isActive()) {
                existing.setArchived(false);
            }
        }
        if (request.isDemo() != null) {
            existing.setDemo(request.isDemo());
        }

        PickupLocation saved = locationRepository.saveAndFlush(existing);
        if (request.vehicleIds() != null) {
            syncAssignedVehicles(saved, request.vehicleIds());
        }
        return pickupLocationService.toLocationResponse(saved, true);
    }

    public PickupLocationResponse updateStatus(String locationId, boolean isActive) {
        PickupLocation existing = locationRepository.findByLocationId(locationId)
                .orElseThrow(() -> new HubNotFoundException("Pickup location not found."));

        existing.setActive(isActive);
        if (isActive) {
            existing.setArchived(false);
        }
        PickupLocation saved = locationRepository.saveAndFlush(existing);
        return pickupLocationService.toLocationResponse(saved, true);
    }

    public Map<String, Object> deleteOrArchive(String locationId) {
        PickupLocation existing = locationRepository.findByLocationId(locationId)
                .orElseThrow(() -> new HubNotFoundException("Pickup location not found."));

        long dependentBookings = bookingRepository.countByPickupLocationIdOrReturnLocationId(locationId, locationId);
        long primaryVehicles = vehicleRepository.countByLocationId(locationId);

        if (dependentBookings > 0 || primaryVehicles > 0) {
            existing.setActive(false);
            existing.setArchived(true);
            PickupLocation archived = locationRepository.saveAndFlush(existing);
            return Map.of(
                    "action", "ARCHIVED",
                    "archived", true,
                    "deleted", false,
                    "message", "Pickup location \"" + existing.getBranchName()
                            + "\" has dependent bookings or fleet assignments and was archived instead of deleted.",
                    "location", pickupLocationService.toLocationResponse(archived, true)
            );
        }

        List<Vehicle> secondaryVehicles = vehicleRepository.findAllAssignedToLocation(locationId);
        for (Vehicle vehicle : secondaryVehicles) {
            vehicle.getSupportedLocations().removeIf(loc -> loc.getLocationId().equals(locationId));
            vehicleRepository.save(vehicle);
        }

        locationRepository.delete(existing);
        return Map.of(
                "action", "DELETED",
                "archived", false,
                "deleted", true,
                "locationId", locationId,
                "message", "Pickup location \"" + existing.getBranchName() + "\" deleted permanently."
        );
    }

    private IndianState resolveValidState(String stateInput) {
        String trimmed = stateInput != null ? stateInput.trim() : "";
        return stateRepository.findByNameIgnoreCase(trimmed)
                .or(() -> stateRepository.findByCodeIgnoreCase(trimmed))
                .orElseThrow(() -> new InvalidHubException(
                        "Unsupported Indian State or Union Territory: " + trimmed
                ));
    }

    private void ensureCityRegistered(String stateName, String cityName) {
        cityRepository.findByStateNameIgnoreCaseAndCityNameIgnoreCase(stateName, cityName)
                .orElseGet(() -> {
                    IndianCity city = new IndianCity();
                    city.setStateName(stateName);
                    city.setCityName(cityName);
                    city.setMajor(false);
                    return cityRepository.save(city);
                });
    }

    private static void validateOperatingHours(String openingTime, String closingTime) {
        LocalTime open = LocalTime.parse(openingTime);
        LocalTime close = LocalTime.parse(closingTime);
        if (!close.isAfter(open)) {
            throw new InvalidHubException("Closing time must be later than opening time.");
        }
    }

    private static String normalizeHubCode(String rawCode) {
        if (rawCode == null || rawCode.isBlank()) {
            return null;
        }
        return rawCode.trim().toUpperCase(Locale.ROOT);
    }

    private static void applyFields(
            PickupLocation target,
            String stateName,
            String cityName,
            LocationUpsertRequest req
    ) {
        target.setState(stateName);
        target.setCity(cityName);
        target.setDistrict(req.district() != null && !req.district().isBlank() ? req.district().trim() : cityName);
        if (req.hubCode() != null && !req.hubCode().isBlank()) {
            target.setHubCode(req.hubCode());
        }
        target.setBranchName(req.branchName().trim());
        target.setCompleteAddress(req.completeAddress().trim());
        target.setPinCode(req.pinCode().trim());
        target.setContactNumber(req.contactNumber().trim());
        target.setLatitude(req.latitude());
        target.setLongitude(req.longitude());
        target.setOpeningTime(req.openingTime().trim());
        target.setClosingTime(req.closingTime().trim());
        target.setOperatingDays(req.operatingDays());
        if (req.businessHours() != null && !req.businessHours().isBlank()) {
            target.setBusinessHours(req.businessHours().trim());
        } else {
            target.setBusinessHours(target.formatBusinessHours());
        }
        if (req.availableVehicleCategories() != null && !req.availableVehicleCategories().isEmpty()) {
            String joined = req.availableVehicleCategories().stream()
                    .map(String::trim)
                    .filter(s -> !s.isEmpty())
                    .distinct()
                    .reduce((a, b) -> a + "," + b)
                    .orElse(PickupLocation.DEFAULT_CATEGORIES);
            target.setAvailableVehicleCategories(joined);
        }
    }

    private void syncAssignedVehicles(PickupLocation branch, List<String> vehicleIds) {
        if (vehicleIds == null) {
            return;
        }
        Set<String> targetIds = new LinkedHashSet<>(vehicleIds);
        List<Vehicle> currentlyAssigned = vehicleRepository.findAllAssignedToLocation(branch.getLocationId());

        for (Vehicle vehicle : currentlyAssigned) {
            if (!targetIds.contains(vehicle.getId()) && !branch.getLocationId().equals(vehicle.getLocationId())) {
                vehicle.getSupportedLocations().removeIf(loc -> loc.getLocationId().equals(branch.getLocationId()));
                vehicleRepository.save(vehicle);
            }
        }

        if (!targetIds.isEmpty()) {
            List<Vehicle> requestedVehicles = vehicleRepository.findAllById(targetIds);
            if (requestedVehicles.size() != targetIds.size()) {
                throw new InvalidHubException("One or more vehicle IDs do not exist.");
            }
            for (Vehicle vehicle : requestedVehicles) {
                vehicle.getSupportedLocations().add(branch);
                vehicleRepository.save(vehicle);
            }
        }
    }
}
