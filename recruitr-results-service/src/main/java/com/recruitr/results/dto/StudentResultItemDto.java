package com.recruitr.results.dto;

import com.recruitr.results.model.ResultStatus;
import lombok.Data;

@Data
public class StudentResultItemDto {
    private Long resultId;
    private Long driveId;
    private String driveTitle;
    private Long roundId;
    private String roundTitle;
    private Integer roundNumber;
    private Double mcqScore;
    private Double codingScore;
    private Double subjectiveScore;
    private Double totalScore;
    private Double percentile;
    private ResultStatus status;
    private boolean resultKeyReleased;
}
