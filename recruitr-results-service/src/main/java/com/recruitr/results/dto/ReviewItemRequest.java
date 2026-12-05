package com.recruitr.results.dto;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class ReviewItemRequest {
    @NotNull(message = "Question ID is required")
    private Long questionId;

    @NotNull(message = "Marks awarded is required")
    private Double marksAwarded;
}
