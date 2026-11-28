package in.pruvo.backend.model.converter;

import in.pruvo.backend.model.TransmissionType;
import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;

@Converter(autoApply = true)
public class TransmissionTypeConverter implements AttributeConverter<TransmissionType, String> {

    @Override
    public String convertToDatabaseColumn(TransmissionType attribute) {
        return attribute != null ? attribute.getDbValue() : null;
    }

    @Override
    public TransmissionType convertToEntityAttribute(String dbData) {
        return dbData != null ? TransmissionType.fromValue(dbData) : null;
    }
}
