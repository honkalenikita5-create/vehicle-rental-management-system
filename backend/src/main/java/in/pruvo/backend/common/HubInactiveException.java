package in.pruvo.backend.common;

import org.springframework.http.HttpStatus;

public class HubInactiveException extends ApiException {

    public HubInactiveException(String message) {
        super(HttpStatus.FORBIDDEN, message);
    }
}
