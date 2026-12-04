package com.recruitr.exam.dto;

import lombok.Data;
import java.util.List;

@Data
public class QuestionDto {
    private Long id;
    private String questionText;
    private String questionType;
    private String optionA;
    private String optionB;
    private String optionC;
    private String optionD;
    private Double marks;
    private String tags;
    private String starterCode;
    private List<TestCaseDto> sampleTestCases;
    // NO correctOption or hidden test cases here — intentional
}
