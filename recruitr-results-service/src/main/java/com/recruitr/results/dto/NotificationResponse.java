package com.recruitr.results.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.Data;
import java.time.LocalDateTime;

@Data
public class NotificationResponse {
    private Long id;
    private Long userId;
    private String title;
    private String message;
    private String type;

    @JsonProperty("isRead")
    private boolean read;

    private LocalDateTime createdAt;
}
