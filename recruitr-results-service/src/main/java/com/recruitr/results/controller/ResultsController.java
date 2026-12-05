package com.recruitr.results.controller;

import com.recruitr.results.dto.*;
import com.recruitr.results.service.ResultsService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class ResultsController {

    private final ResultsService resultsService;

    // Called internally by Exam Engine after submission
    @PostMapping("/results/score")
    public ResponseEntity<ScoreResponse> scoreMcq(
            @RequestBody ScoreRequest request) {
        return ResponseEntity.ok(
                resultsService.scoreMcq(request));
    }

    // Get all results across rounds for logged-in student
    @GetMapping("/results/student/{studentId}")
    public ResponseEntity<List<StudentResultItemDto>> getStudentResults(
            @PathVariable Long studentId,
            @RequestHeader("X-User-Id") String callerUserId,
            @RequestHeader("X-User-Role") String role) {
        return ResponseEntity.ok(
                resultsService.getResultsForStudent(
                    studentId, callerUserId, role));
    }

    // Get result for a specific student in a round
    @GetMapping("/results/student/{studentId}/round/{roundId}")
    public ResponseEntity<ResultResponse> getStudentResult(
            @PathVariable Long studentId,
            @PathVariable Long roundId) {
        return ResponseEntity.ok(
                resultsService.getResultForStudent(
                    studentId, roundId));
    }

    // Get all results for a round sorted by totalScore DESC (COMPANY_ADMIN / SUPER_ADMIN)
    @GetMapping("/results/round/{roundId}")
    public ResponseEntity<List<ResultResponse>> getRoundResults(
            @PathVariable Long roundId,
            @RequestHeader("X-User-Role") String role) {
        return ResponseEntity.ok(
                resultsService.getResultsForRound(
                    roundId, role));
    }

    // Get SUBJECTIVE & CODING responses for grading (COMPANY_ADMIN / SUPER_ADMIN)
    @GetMapping("/results/{resultId}/responses")
    public ResponseEntity<List<ResultQuestionResponseDto>> getResultResponses(
            @PathVariable Long resultId,
            @RequestHeader("X-User-Role") String role) {
        return ResponseEntity.ok(
                resultsService.getResultReviewResponses(
                    resultId, role));
    }

    // Submit subjective/coding grades (COMPANY_ADMIN / SUPER_ADMIN)
    @PostMapping("/results/{resultId}/review")
    public ResponseEntity<ResultResponse> reviewSubjective(
            @PathVariable Long resultId,
            @Valid @RequestBody List<@Valid ReviewItemRequest> reviews,
            @RequestHeader("X-User-Id") String reviewerUserId,
            @RequestHeader("X-User-Role") String role) {
        return ResponseEntity.ok(
                resultsService.submitReview(
                    resultId, reviews, reviewerUserId, role));
    }

    // Release answer key for a round (COMPANY_ADMIN / SUPER_ADMIN)
    @PostMapping("/results/round/{roundId}/release-key")
    public ResponseEntity<ReleaseKeyResponse> releaseKey(
            @PathVariable Long roundId,
            @RequestHeader("X-User-Role") String role) {
        return ResponseEntity.ok(
                resultsService.releaseResultKey(roundId, role));
    }

    // Finalize round: percentiles, status, enrollment rollover & notifications
    @PostMapping({"/results/round/{roundId}/finalize", "/results/round/{roundId}/advance"})
    public ResponseEntity<FinalizeRoundResponse> finalizeRound(
            @PathVariable Long roundId,
            @RequestBody(required = false) AdvanceRoundRequest request,
            @RequestHeader("X-User-Role") String role) {
        return ResponseEntity.ok(
                resultsService.finalizeRound(
                    roundId, role));
    }

    // Student Answer Key View
    @GetMapping("/results/{resultId}/answer-key")
    public ResponseEntity<List<AnswerKeyQuestionDto>> getAnswerKey(
            @PathVariable Long resultId,
            @RequestHeader("X-User-Id") String callerUserId,
            @RequestHeader("X-User-Role") String role) {
        return ResponseEntity.ok(
                resultsService.getAnswerKey(
                    resultId, callerUserId, role));
    }

    // College placement analytics (COLLEGE_ADMIN / SUPER_ADMIN)
    @GetMapping("/results/analytics/college")
    public ResponseEntity<CollegeAnalyticsResponse> getCollegeAnalytics(
            @RequestParam(required = false) Long driveId,
            @RequestHeader(value = "X-User-Id", required = false) String callerUserId,
            @RequestHeader("X-User-Role") String role) {
        return ResponseEntity.ok(
                resultsService.getCollegeAnalytics(
                    driveId, callerUserId, role));
    }

    // Platform-wide analytics (SUPER_ADMIN only)
    @GetMapping("/results/analytics/platform")
    public ResponseEntity<PlatformAnalyticsResponse> getPlatformAnalytics(
            @RequestHeader("X-User-Role") String role) {
        return ResponseEntity.ok(
                resultsService.getPlatformAnalytics(role));
    }

    // Get all notifications for logged-in user
    @GetMapping("/notifications")
    public ResponseEntity<List<NotificationResponse>> getMyNotifications(
            @RequestHeader("X-User-Id") String callerUserId) {
        return ResponseEntity.ok(
                resultsService.getNotifications(Long.parseLong(callerUserId)));
    }

    // Legacy userId-scoped notification getter preserved for backward compatibility
    @GetMapping("/notifications/{userId}")
    public ResponseEntity<List<NotificationResponse>> getNotifications(
            @PathVariable Long userId) {
        return ResponseEntity.ok(
                resultsService.getNotifications(userId));
    }

    // Mark all notifications as read (mapped before /{id}/read)
    @PutMapping("/notifications/read-all")
    public ResponseEntity<Void> markAllRead(
            @RequestHeader("X-User-Id") String callerUserId) {
        resultsService.markAllNotificationsRead(Long.parseLong(callerUserId));
        return ResponseEntity.noContent().build();
    }

    // Mark notification as read (only if owned by caller)
    @RequestMapping(
            value = "/notifications/{id}/read",
            method = {RequestMethod.PUT, RequestMethod.PATCH})
    public ResponseEntity<NotificationResponse> markRead(
            @PathVariable Long id,
            @RequestHeader("X-User-Id") String callerUserId) {
        return ResponseEntity.ok(
                resultsService.markNotificationRead(
                    id, Long.parseLong(callerUserId)));
    }
}
