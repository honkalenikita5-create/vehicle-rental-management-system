package in.pruvo.backend.common;

import org.springframework.http.HttpStatus;

public class DuplicateHubException extends ApiException {

    public DuplicateHubException(String message) {
        super(HttpStatus.CONFLICT, message);
    }
}
