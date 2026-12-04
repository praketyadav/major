package com.recruitr.exam.dto;

import lombok.Data;

@Data
public class WarningRequest {
    private String warningType;
    private String eventType;
    private String metadata;

    public String resolveType() {
        if (eventType != null && !eventType.isBlank()) {
            return eventType;
        }
        return warningType;
    }
}
