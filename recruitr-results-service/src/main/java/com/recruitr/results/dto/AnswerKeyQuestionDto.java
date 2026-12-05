package com.recruitr.results.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.Data;
import java.util.Map;

@Data
public class AnswerKeyQuestionDto {
    private Long questionId;
    private String questionText;
    private String questionType;
    private Double marks;
    private Map<String, String> options;
    private String correctOption;
    private String selectedOption;
    private String subjectiveAnswer;
    private String codeLanguage;
    private Double marksAwarded;
    private Boolean passedAllTestCases;
    private Integer passedTestCases;
    private Integer totalTestCases;
    private Boolean autoGraded;

    @JsonProperty("isCorrect")
    private Boolean isCorrect;
}
