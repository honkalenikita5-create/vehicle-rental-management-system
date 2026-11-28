package in.pruvo.backend.service;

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

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * Service abstraction for India-wide hub coverage, customer pickup lookup,
 * overloaded hub search, GPS nearby lookup, and admin fleet-hub operations.
 */
public interface HubService {

    List<StateSummaryResponse> listStates();

    List<CitySummaryResponse> listCitiesByState(String state);

    List<PickupLocationResponse> listActiveHubs(String state, String city, String category);

    List<PickupLocationResponse> listAllHubsForAdmin(String state, String city);

    // Method Overloading requirement: searchHubs across 1, 2, and 3 parameters
    List<PickupLocationResponse> searchHubs(String city);

    List<PickupLocationResponse> searchHubs(String city, String state);

    List<PickupLocationResponse> searchHubs(String city, String state, String pincode);

    LocationSearchResponse searchByKeyword(String keyword);

    PickupLocationResponse getHubById(String id, boolean isAdmin);

    List<PickupLocationResponse> getNearbyHubs(Double latitude, Double longitude, Double radiusKm);

    LocationAvailableVehiclesResponse getAvailableVehiclesAtHub(
            String id,
            Instant pickupAt,
            Instant returnAt,
            boolean isAdmin
    );

    PickupLocationResponse createHub(LocationUpsertRequest request);

    PickupLocationResponse updateHub(String id, LocationUpsertRequest request);

    PickupLocationResponse updateHubStatus(String id, boolean isActive);

    Map<String, Object> deleteOrArchiveHub(String id);

    List<AvailableVehicleResponse> assignVehiclesToHub(String hubId, HubVehicleAssignRequest request);

    VehicleTransferResponse transferVehicleBetweenHubs(VehicleTransferRequest request, String adminId);

    List<VehicleTransferResponse> getTransferHistory(String hubId, String vehicleId);

    List<HubBookingSummaryResponse> getHubBookings(String hubId);
}
