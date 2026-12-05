package com.recruitr.results.dto;

import com.recruitr.results.model.ResultStatus;
import lombok.Data;

import java.util.List;

@Data
public class CollegeAnalyticsResponse {

    private Summary summary;
    private List<RoundFunnelItem> roundFunnel;
    private List<ShortlistedStudentItem> shortlistedStudents;

    @Data
    public static class Summary {
        private long totalStudents;
        private long totalDrives;
        private long totalSubmissions;
        private long totalAdvanced;
        private long totalEliminated;
        private double qualificationRate;
    }

    @Data
    public static class RoundFunnelItem {
        private Long driveId;
        private String driveTitle;
        private Long roundId;
        private Integer roundNumber;
        private String roundTitle;
        private Double cutoffScore;
        private long enrolledCount;
        private long submittedCount;
        private long advancedCount;
        private double avgScore;
        private double passRate;
    }

    @Data
    public static class ShortlistedStudentItem {
        private Long studentId;
        private Long driveId;
        private String driveTitle;
        private Long roundId;
        private Integer roundNumber;
        private String roundTitle;
        private Double mcqScore;
        private Double codingScore;
        private Double subjectiveScore;
        private Double totalScore;
        private Double percentile;
        private ResultStatus status;
    }
}

