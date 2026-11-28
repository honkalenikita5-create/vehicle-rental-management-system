package in.pruvo.backend.dto.location;

public record CitySummaryResponse(
        String id,
        String state,
        String city,
        boolean major,
        boolean supported,
        long activeBranchCount,
        boolean hasActiveBranches,
        long availableVehicleCount
) {
}
