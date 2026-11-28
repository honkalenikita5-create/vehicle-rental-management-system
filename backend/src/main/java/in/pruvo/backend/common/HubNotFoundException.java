package in.pruvo.backend.common;

import org.springframework.http.HttpStatus;

public class HubNotFoundException extends ApiException {

    public HubNotFoundException(String message) {
        super(HttpStatus.NOT_FOUND, message);
    }
}
