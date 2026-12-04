package com.recruitr.exam.dto;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class StartExamRequest {
    // Optional when X-User-Id header is provided by the gateway
    private Long studentId;

    @NotNull(message = "Round ID is required")
    private Long roundId;
}
