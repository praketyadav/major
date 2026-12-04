package com.recruitr.exam.dto;

import lombok.Data;

@Data
public class TestCaseResultDto {
    private String input;
    private String expectedOutput;
    private String actualOutput;
    private String stderr;
    private String compileOutput;
    private String status;
    private boolean passed;
    private String time;
    private Integer memory;
}
