package in.pruvo.backend.dto.auth;

import com.fasterxml.jackson.annotation.JsonProperty;
import in.pruvo.backend.model.User;
import in.pruvo.backend.model.UserRole;

import java.time.Instant;

public record UserResponse(
        String id,
        String fullName,
        String email,
        String phone,
        UserRole role,
        @JsonProperty("isActive") boolean isActive,
        Instant createdAt,
        Instant updatedAt
) {
    public static UserResponse from(User user) {
        return new UserResponse(
                user.getId(),
                user.getFullName(),
                user.getEmail(),
                user.getPhone(),
                user.getRole(),
                user.isActive(),
                user.getCreatedAt(),
                user.getUpdatedAt()
        );
    }
}
