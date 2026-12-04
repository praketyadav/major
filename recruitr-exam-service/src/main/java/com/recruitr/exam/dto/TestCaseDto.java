package com.recruitr.exam.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.Data;

@Data
public class TestCaseDto {
    private String input;
    private String expectedOutput;

    @JsonProperty("isHidden")
    private boolean hidden;
}
