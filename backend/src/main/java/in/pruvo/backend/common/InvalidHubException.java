package in.pruvo.backend.common;

import org.springframework.http.HttpStatus;

public class InvalidHubException extends ApiException {

    public InvalidHubException(String message) {
        super(HttpStatus.BAD_REQUEST, message);
    }
}
