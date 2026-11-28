package in.pruvo.backend.dto.location;

public record StateSummaryResponse(
        String code,
        String name,
        boolean unionTerritory,
        long activeBranchCount,
        long availableVehicleCount,
        boolean hasActiveBranches
) {
}
