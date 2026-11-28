package com.pruvo.service;

import in.pruvo.backend.dto.location.LocationSearchResponse;
import in.pruvo.backend.dto.location.PickupLocationResponse;

import java.util.List;

/**
 * Service interface for India-wide PRUVO rental hub search and lookup operations.
 * Demonstrates Java OOP abstraction and compile-time polymorphism via overloaded
 * {@code searchHubs} methods across city, state, PIN code, category, and geo-radius criteria.
 */
public interface HubService {

    /**
     * Searches active operational pickup hubs located in the given city.
     *
     * @param city city name (e.g. "Jabalpur", "New Delhi")
     * @return sorted list of matching active pickup hubs
     */
    List<PickupLocationResponse> searchHubs(String city);

    /**
     * Overloaded search for active operational pickup hubs by city and Indian State/UT.
     *
     * @param city  city name (optional if searching entire state)
     * @param state Indian State/UT name or 2-letter code (e.g. "Madhya Pradesh", "MP")
     * @return sorted list of matching active pickup hubs
     */
    List<PickupLocationResponse> searchHubs(String city, String state);

    /**
     * Overloaded search for active operational pickup hubs by city, State/UT, and 6-digit PIN code.
     *
     * @param city    city name (optional)
     * @param state   Indian State/UT name or code (optional)
     * @param pincode 6-digit Indian postal PIN code (optional)
     * @return sorted list of matching active pickup hubs
     */
    List<PickupLocationResponse> searchHubs(String city, String state, String pincode);

    /**
     * Overloaded search for active operational pickup hubs filtered by city, State/UT,
     * PIN code, and supported vehicle category slug (e.g. "cars", "suvs", "electric").
     *
     * @param city            city name (optional)
     * @param state           Indian State/UT name or code (optional)
     * @param pincode         6-digit Indian postal PIN code (optional)
     * @param vehicleCategory vehicle category slug (optional)
     * @return sorted list of matching active pickup hubs supporting the category
     */
    List<PickupLocationResponse> searchHubs(
            String city,
            String state,
            String pincode,
            String vehicleCategory
    );

    /**
     * Overloaded spatial search for active operational pickup hubs that have valid
     * database coordinates within {@code radiusKm} of the provided latitude/longitude.
     *
     * @param latitude  reference latitude in decimal degrees [-90, 90]
     * @param longitude reference longitude in decimal degrees [-180, 180]
     * @param radiusKm  search radius in kilometres (> 0)
     * @return matching active hubs sorted nearest-first by Haversine distance
     */
    List<PickupLocationResponse> searchHubs(double latitude, double longitude, double radiusKm);

    /**
     * Searches active hubs and pan-India cities by keyword (hub code, city, district, state, or PIN).
     *
     * @param keyword search text
     * @return structured search response containing matching hubs and city summaries
     */
    LocationSearchResponse searchHubsByKeyword(String keyword);

    /**
     * Retrieves a single hub by its identifier, enforcing active visibility for non-admin callers.
     *
     * @param hubId   hub location identifier
     * @param isAdmin whether the caller has administrator privileges
     * @return pickup hub details
     */
    PickupLocationResponse getHubById(String hubId, boolean isAdmin);

    /**
     * Lists all active, non-archived operational pickup hubs across India.
     *
     * @return active hubs sorted by state, city, and hub name
     */
    List<PickupLocationResponse> listAllActiveHubs();
}
