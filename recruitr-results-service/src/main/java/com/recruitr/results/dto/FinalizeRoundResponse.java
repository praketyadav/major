package com.recruitr.results.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import java.util.List;

@Data
public class FinalizeRoundResponse {
    private Long roundId;
    private int totalCandidates;
    private int advanced;
    private int eliminated;
    private int pendingReviews;
    private boolean nextRoundExists;
    private List<FailureItem> failures;

    @Data
    @NoArgsConstructor
    @AllArgsConstructor
    public static class FailureItem {
        private Long studentId;
        private String reason;
    }
}
