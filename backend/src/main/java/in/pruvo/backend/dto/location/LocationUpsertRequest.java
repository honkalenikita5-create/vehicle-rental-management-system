package in.pruvo.backend.dto.location;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.util.List;

public record LocationUpsertRequest(
        @NotBlank(message = "State or Union Territory is required.")
        @Size(max = 100, message = "State name must not exceed 100 characters.")
        String state,

        @NotBlank(message = "City or town name is required.")
        @Size(max = 100, message = "City name must not exceed 100 characters.")
        String city,

        @Size(max = 100, message = "District name must not exceed 100 characters.")
        String district,

        @Size(max = 32, message = "Hub code must not exceed 32 characters.")
        String hubCode,

        @NotBlank(message = "Branch name is required.")
        @Size(min = 2, max = 160, message = "Branch name must be between 2 and 160 characters.")
        String branchName,

        @NotBlank(message = "Complete postal address is required.")
        @Size(min = 5, max = 500, message = "Complete address must be between 5 and 500 characters.")
        String completeAddress,

        @NotBlank(message = "6-digit Indian PIN code is required.")
        @Pattern(regexp = "^[1-9][0-9]{5}$", message = "PIN code must be a valid 6-digit Indian postal code.")
        String pinCode,

        @NotBlank(message = "Branch contact number is required.")
        @Size(min = 6, max = 32, message = "Contact number must be between 6 and 32 characters.")
        String contactNumber,

        Double latitude,
        Double longitude,

        @NotBlank(message = "Opening time is required (HH:mm).")
        @Pattern(regexp = "^([01]\\d|2[0-3]):[0-5]\\d$", message = "Opening time must use 24-hour HH:mm format.")
        String openingTime,

        @NotBlank(message = "Closing time is required (HH:mm).")
        @Pattern(regexp = "^([01]\\d|2[0-3]):[0-5]\\d$", message = "Closing time must use 24-hour HH:mm format.")
        String closingTime,

        @Size(max = 64, message = "Operating days must not exceed 64 characters.")
        String operatingDays,

        @Size(max = 120, message = "Business hours summary must not exceed 120 characters.")
        String businessHours,

        List<String> availableVehicleCategories,

        @JsonProperty("isActive")
        Boolean isActive,

        @JsonProperty("isDemo")
        Boolean isDemo,

        List<String> vehicleIds
) {
}
