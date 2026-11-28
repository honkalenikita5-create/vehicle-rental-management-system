package in.pruvo.backend.model.converter;

import in.pruvo.backend.model.BookingStatus;
import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;

@Converter(autoApply = true)
public class BookingStatusConverter implements AttributeConverter<BookingStatus, String> {

    @Override
    public String convertToDatabaseColumn(BookingStatus attribute) {
        return attribute != null ? attribute.getDbValue() : null;
    }

    @Override
    public BookingStatus convertToEntityAttribute(String dbData) {
        return dbData != null ? BookingStatus.fromValue(dbData) : null;
    }
}
