package com.recruitr.results.dto;

import lombok.Data;

import java.util.List;

@Data
public class PlatformAnalyticsResponse {

    private Summary summary;
    private ScoreAverages scoreAverages;
    private List<DriveBreakdownItem> driveBreakdown;

    @Data
    public static class Summary {
        private long totalCompanies;
        private long totalColleges;
        private long totalStudents;
        private long totalDrives;
        private long totalRounds;
        private long totalSubmissions;
        private long totalAdvanced;
        private long totalEliminated;
        private long pendingReviews;
        private double overallPassRate;
    }

    @Data
    public static class ScoreAverages {
        private double avgMcqScore;
        private double avgCodingScore;
        private double avgSubjectiveScore;
        private double avgTotalScore;
    }

    @Data
    public static class DriveBreakdownItem {
        private Long driveId;
        private String driveTitle;
        private int roundsCount;
        private long totalSubmissions;
        private long advancedCount;
        private long eliminatedCount;
        private double avgScore;
        private double passRate;
    }
}

