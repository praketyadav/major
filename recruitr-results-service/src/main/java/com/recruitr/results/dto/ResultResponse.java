package com.recruitr.results.dto;

import com.recruitr.results.model.ResultStatus;
import lombok.Data;
import java.time.LocalDateTime;

@Data
public class ResultResponse {
    private Long id;
    private Long studentId;
    private Long roundId;
    private Long driveId;
    private Long sessionId;
    private Double mcqScore;
    private Double codingScore;
    private Double subjectiveScore;
    private Double totalScore;
    private Double percentile;
    private boolean subjectiveReviewed;
    private boolean resultKeyReleased;
    private ResultStatus status;
    private LocalDateTime createdAt;
}
