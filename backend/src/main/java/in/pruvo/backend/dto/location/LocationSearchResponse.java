package in.pruvo.backend.dto.location;

import java.util.List;

public record LocationSearchResponse(
        String keyword,
        List<PickupLocationResponse> branches,
        List<CitySummaryResponse> cities,
        int totalBranches,
        int totalCities
) {
}
