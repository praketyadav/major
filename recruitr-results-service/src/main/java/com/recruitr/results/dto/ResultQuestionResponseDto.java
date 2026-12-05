package com.recruitr.results.dto;

import lombok.Data;

@Data
public class ResultQuestionResponseDto {
    private Long questionId;
    private String questionText;
    private String questionType;
    private Double marks;
    private String subjectiveAnswer;
    private String codeLanguage;
    private Double marksAwarded;
    private Boolean passedAllTestCases;
    private Integer passedTestCases;
    private Integer totalTestCases;
    private Boolean autoGraded;
}
