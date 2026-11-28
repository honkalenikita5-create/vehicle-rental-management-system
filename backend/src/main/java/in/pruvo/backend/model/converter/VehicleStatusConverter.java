package in.pruvo.backend.model.converter;

import in.pruvo.backend.model.VehicleStatus;
import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;

@Converter(autoApply = true)
public class VehicleStatusConverter implements AttributeConverter<VehicleStatus, String> {

    @Override
    public String convertToDatabaseColumn(VehicleStatus attribute) {
        return attribute != null ? attribute.getDbValue() : null;
    }

    @Override
    public VehicleStatus convertToEntityAttribute(String dbData) {
        return dbData != null ? VehicleStatus.fromValue(dbData) : null;
    }
}
