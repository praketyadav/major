package com.recruitr.exam.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class RunCodeRequest {
    @NotNull(message = "Question ID is required")
    private Long questionId;

    @NotBlank(message = "Language is required")
    private String language;

    @NotNull(message = "Source code is required")
    private String sourceCode;

    private String customInput;
}
