package in.pruvo.backend.model.converter;

import in.pruvo.backend.model.FuelType;
import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;

@Converter(autoApply = true)
public class FuelTypeConverter implements AttributeConverter<FuelType, String> {

    @Override
    public String convertToDatabaseColumn(FuelType attribute) {
        return attribute != null ? attribute.getDbValue() : null;
    }

    @Override
    public FuelType convertToEntityAttribute(String dbData) {
        return dbData != null ? FuelType.fromValue(dbData) : null;
    }
}
