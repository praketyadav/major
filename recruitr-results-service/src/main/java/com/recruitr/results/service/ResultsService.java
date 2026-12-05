package com.recruitr.results.service;

import com.recruitr.results.dto.*;
import com.recruitr.results.exception.*;
import com.recruitr.results.model.*;
import com.recruitr.results.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ResultsService {

    private final ResultRepository resultRepository;
    private final SubjectiveReviewRepository subjectiveReviewRepository;
    private final NotificationRepository notificationRepository;
    private final RestTemplate restTemplate;

    @Value("${services.exam-url}")
    private String examUrl;

    @Value("${services.drive-url}")
    private String driveUrl;

    @Value("${services.enrollment-url}")
    private String enrollmentUrl;

    // ── Automated MCQ Grading on Submission (Idempotent) ─

    @Transactional
    public ScoreResponse scoreMcq(ScoreRequest request) {
        if (request.getSessionId() == null) {
            throw new BadRequestException("Session ID is required.");
        }

        // Resolve session metadata if studentId/roundId were omitted
        Long studentId = request.getStudentId();
        Long roundId = request.getRoundId();
        if (studentId == null || roundId == null) {
            Map<?, ?> sessionData = restTemplate.getForObject(
                    examUrl + "/api/v1/session/" + request.getSessionId(),
                    Map.class);
            if (sessionData != null) {
                if (studentId == null && sessionData.get("studentId") != null) {
                    studentId = ((Number) sessionData.get("studentId")).longValue();
                }
                if (roundId == null && sessionData.get("roundId") != null) {
                    roundId = ((Number) sessionData.get("roundId")).longValue();
                }
            }
        }
        if (studentId == null || roundId == null) {
            throw new BadRequestException("Student ID and Round ID are required.");
        }

        // 1. Fetch student responses from Exam Service
        List<Map<?, ?>> responses = fetchSessionResponses(request.getSessionId());

        // 2. Fetch round & questions with answer key from Drive Service
        Map<?, ?> roundData = fetchRoundDataSafe(roundId);
        Long driveId = roundData != null && roundData.get("driveId") != null
                ? ((Number) roundData.get("driveId")).longValue()
                : null;

        List<Map<?, ?>> questions = fetchRoundQuestionsSafe(driveId, roundId);

        // 3. Build answer key map, auto-graded coding marks, and SUBJECTIVE question IDs
        Map<Long, String> answerKey = new HashMap<>();
        Map<Long, Double> marksMap = new HashMap<>();
        Map<Long, Double> codingMarksMap = new HashMap<>();
        Set<Long> subjectiveQuestionIds = new HashSet<>();

        for (Map<?, ?> q : questions) {
            if (q.get("id") == null) continue;
            Long qId = ((Number) q.get("id")).longValue();
            String qType = q.get("questionType") != null ? q.get("questionType").toString() : "MCQ";
            Double marks = q.get("marks") != null ? ((Number) q.get("marks")).doubleValue() : 0.0;
            marksMap.put(qId, marks);

            if ("MCQ".equalsIgnoreCase(qType)) {
                String correct = q.get("correctOption") != null ? q.get("correctOption").toString() : null;
                answerKey.put(qId, correct);
            } else if ("CODING".equalsIgnoreCase(qType)) {
                codingMarksMap.put(qId, marks);
            } else if ("SUBJECTIVE".equalsIgnoreCase(qType)) {
                subjectiveQuestionIds.add(qId);
            }
        }

        // 4. Compute MCQ score and auto-graded CODING score
        double mcqScore = 0.0;
        double codingScore = 0.0;
        for (Map<?, ?> response : responses) {
            if (response.get("questionId") == null) continue;
            Long qId = ((Number) response.get("questionId")).longValue();

            if (answerKey.containsKey(qId)) {
                String selected = response.get("selectedOption") != null
                        ? response.get("selectedOption").toString().trim()
                        : null;
                String correct = answerKey.get(qId);
                if (selected != null && selected.equalsIgnoreCase(correct)) {
                    mcqScore += marksMap.getOrDefault(qId, 0.0);
                }
            } else if (codingMarksMap.containsKey(qId)) {
                Boolean passedAll = parseBoolean(response.get("passedAllTestCases"));
                if (Boolean.TRUE.equals(passedAll)) {
                    codingScore += codingMarksMap.get(qId);
                }
            }
        }

        // 5. Upsert Result idempotently by (studentId, sessionId) or (studentId, roundId)
        Optional<Result> existingOpt = resultRepository.findByStudentIdAndSessionId(studentId, request.getSessionId());
        if (existingOpt.isEmpty()) {
            existingOpt = resultRepository.findByStudentIdAndRoundId(studentId, roundId);
        }

        boolean isNew = existingOpt.isEmpty();
        Result result = existingOpt.orElseGet(Result::new);
        result.setStudentId(studentId);
        result.setRoundId(roundId);
        result.setDriveId(driveId);
        result.setSessionId(request.getSessionId());
        result.setMcqScore(mcqScore);
        result.setCodingScore(codingScore);
        if (isNew) {
            result.setSubjectiveScore(0.0);
            result.setStatus(ResultStatus.UNDER_REVIEW);
        }
        double subjectiveScore = result.getSubjectiveScore() != null ? result.getSubjectiveScore() : 0.0;
        result.setSubjectiveScore(subjectiveScore);
        result.setTotalScore(mcqScore + codingScore + subjectiveScore);

        if (subjectiveQuestionIds.isEmpty()) {
            result.setSubjectiveReviewed(true);
        } else if (!isNew) {
            Set<Long> reviewedIds = subjectiveReviewRepository.findByResultId(result.getId()).stream()
                    .map(SubjectiveReview::getQuestionId)
                    .collect(Collectors.toSet());
            result.setSubjectiveReviewed(reviewedIds.containsAll(subjectiveQuestionIds));
        } else {
            result.setSubjectiveReviewed(false);
        }

        Result saved = resultRepository.save(result);

        // 6. Notify student once on initial scoring
        if (isNew) {
            String submitType = "EXAM_SUBMITTED_" + request.getSessionId();
            if (!notificationRepository.existsByUserIdAndType(studentId, submitType)) {
                createNotification(
                        studentId,
                        "Exam Submitted",
                        "Your exam submission has been received. MCQ Score: " + mcqScore,
                        submitType);
            }
        }

        ScoreResponse scoreResp = new ScoreResponse();
        scoreResp.setResultId(saved.getId());
        scoreResp.setMcqScore(mcqScore);
        scoreResp.setMessage(saved.isSubjectiveReviewed()
                ? "Automated grading complete."
                : "MCQ scoring complete. Subjective/Coding answers pending review.");
        return scoreResp;
    }

    // ── Get Result for Student in Round ──────────────────

    public ResultResponse getResultForStudent(Long studentId, Long roundId) {
        Result result = resultRepository
                .findByStudentIdAndRoundId(studentId, roundId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Result not found for student " + studentId + " round " + roundId));
        return mapToResponse(result);
    }

    // ── 1.2a: Get All Results for Round (Admin) ──────────

    public List<ResultResponse> getResultsForRound(Long roundId, String callerRole) {
        requireAdmin(callerRole);
        List<Result> results = resultRepository.findByRoundIdOrderByTotalScoreDesc(roundId);
        return results.stream()
                .map(this::mapToResponse)
                .collect(Collectors.toList());
    }

    // ── 1.2b: Get SUBJECTIVE & CODING Responses ──────────

    public List<ResultQuestionResponseDto> getResultReviewResponses(
            Long resultId, String callerRole) {
        requireAdmin(callerRole);
        Result result = resultRepository.findById(resultId)
                .orElseThrow(() -> new ResourceNotFoundException("Result not found: " + resultId));

        Long driveId = resolveDriveId(result);
        List<Map<?, ?>> questions = fetchRoundQuestions(driveId, result.getRoundId());
        Map<Long, Map<?, ?>> responseMap = indexResponsesByQuestionId(
                fetchSessionResponses(result.getSessionId()));
        Map<Long, SubjectiveReview> reviewMap = subjectiveReviewRepository.findByResultId(resultId)
                .stream()
                .collect(Collectors.toMap(SubjectiveReview::getQuestionId, r -> r, (a, b) -> b));

        List<ResultQuestionResponseDto> items = new ArrayList<>();
        for (Map<?, ?> q : questions) {
            if (q.get("id") == null) continue;
            String qType = q.get("questionType") != null ? q.get("questionType").toString() : "MCQ";
            if (!"SUBJECTIVE".equalsIgnoreCase(qType) && !"CODING".equalsIgnoreCase(qType)) {
                continue;
            }
            Long qId = ((Number) q.get("id")).longValue();
            Map<?, ?> resp = responseMap.get(qId);
            SubjectiveReview review = reviewMap.get(qId);

            boolean isCoding = "CODING".equalsIgnoreCase(qType);
            double maxMarks = q.get("marks") != null ? ((Number) q.get("marks")).doubleValue() : 0.0;

            ResultQuestionResponseDto dto = new ResultQuestionResponseDto();
            dto.setQuestionId(qId);
            dto.setQuestionText(q.get("questionText") != null ? q.get("questionText").toString() : "");
            dto.setQuestionType(qType.toUpperCase());
            dto.setMarks(maxMarks);
            dto.setSubjectiveAnswer(resp != null && resp.get("subjectiveAnswer") != null
                    ? resp.get("subjectiveAnswer").toString()
                    : null);
            dto.setCodeLanguage(isCoding
                    && resp != null && resp.get("codeLanguage") != null
                    ? resp.get("codeLanguage").toString()
                    : null);
            dto.setAutoGraded(isCoding);

            if (isCoding) {
                Boolean passedAll = parseBoolean(resp != null ? resp.get("passedAllTestCases") : null);
                dto.setPassedAllTestCases(passedAll);
                dto.setPassedTestCases(parseInteger(resp != null ? resp.get("passedTestCases") : null));
                dto.setTotalTestCases(parseInteger(resp != null ? resp.get("totalTestCases") : null));
                dto.setMarksAwarded(Boolean.TRUE.equals(passedAll) ? maxMarks : 0.0);
            } else {
                dto.setMarksAwarded(review != null ? review.getMarksAwarded() : null);
            }
            items.add(dto);
        }
        return items;
    }

    // ── 1.2c: Submit Subjective/Coding Grades ────────────

    @Transactional
    public ResultResponse submitReview(
            Long resultId,
            List<ReviewItemRequest> reviews,
            String reviewerUserId,
            String callerRole) {
        requireAdmin(callerRole);
        if (reviews == null || reviews.isEmpty()) {
            throw new BadRequestException("At least one review entry is required.");
        }

        Result result = resultRepository.findById(resultId)
                .orElseThrow(() -> new ResourceNotFoundException("Result not found: " + resultId));

        Long reviewerId;
        try {
            reviewerId = Long.parseLong(reviewerUserId);
        } catch (Exception e) {
            throw new AccessDeniedException("Invalid reviewer identity.");
        }

        Long driveId = resolveDriveId(result);
        List<Map<?, ?>> questions = fetchRoundQuestions(driveId, result.getRoundId());

        Map<Long, Double> subjectiveMaxMarks = new HashMap<>();
        Set<Long> codingQuestionIds = new HashSet<>();
        for (Map<?, ?> q : questions) {
            if (q.get("id") == null) continue;
            Long qId = ((Number) q.get("id")).longValue();
            String qType = q.get("questionType") != null ? q.get("questionType").toString() : "MCQ";
            if ("SUBJECTIVE".equalsIgnoreCase(qType)) {
                double maxMarks = q.get("marks") != null ? ((Number) q.get("marks")).doubleValue() : 0.0;
                subjectiveMaxMarks.put(qId, maxMarks);
            } else if ("CODING".equalsIgnoreCase(qType)) {
                codingQuestionIds.add(qId);
            }
        }

        // Keep only SUBJECTIVE review items; CODING questions are auto-graded so skip them if sent
        List<ReviewItemRequest> subjectiveReviews = new ArrayList<>();
        for (ReviewItemRequest item : reviews) {
            Long qId = item.getQuestionId();
            if (codingQuestionIds.contains(qId)) {
                continue;
            }
            if (!subjectiveMaxMarks.containsKey(qId)) {
                throw new BadRequestException(
                        "Question " + qId + " is not a SUBJECTIVE question in this session.");
            }
            double maxMarks = subjectiveMaxMarks.get(qId);
            double awarded = item.getMarksAwarded();
            if (awarded < 0.0 || awarded > maxMarks) {
                throw new BadRequestException(
                        "Marks for question " + qId + " must be between 0 and " + formatMax(maxMarks) + ".");
            }
            subjectiveReviews.add(item);
        }

        // Upsert SubjectiveReview rows for SUBJECTIVE questions only
        for (ReviewItemRequest item : subjectiveReviews) {
            SubjectiveReview review = subjectiveReviewRepository
                    .findByResultIdAndQuestionId(resultId, item.getQuestionId())
                    .orElseGet(SubjectiveReview::new);
            review.setResultId(resultId);
            review.setQuestionId(item.getQuestionId());
            review.setMarksAwarded(item.getMarksAwarded());
            review.setReviewedBy(reviewerId);
            review.setReviewedAt(LocalDateTime.now());
            subjectiveReviewRepository.save(review);
        }

        // Recalculate totals & review completeness (ignoring any stale CODING review rows if present)
        List<SubjectiveReview> allReviews = subjectiveReviewRepository.findByResultId(resultId);
        double subjectiveTotal = allReviews.stream()
                .filter(rev -> subjectiveMaxMarks.containsKey(rev.getQuestionId()))
                .mapToDouble(SubjectiveReview::getMarksAwarded)
                .sum();

        Set<Long> reviewedQuestionIds = allReviews.stream()
                .map(SubjectiveReview::getQuestionId)
                .filter(subjectiveMaxMarks::containsKey)
                .collect(Collectors.toSet());

        double mcq = result.getMcqScore() != null ? result.getMcqScore() : 0.0;
        double coding = result.getCodingScore() != null ? result.getCodingScore() : 0.0;
        result.setSubjectiveScore(subjectiveTotal);
        result.setTotalScore(mcq + coding + subjectiveTotal);
        result.setSubjectiveReviewed(reviewedQuestionIds.containsAll(subjectiveMaxMarks.keySet()));
        Result saved = resultRepository.save(result);

        return mapToResponse(saved);
    }

    // ── 1.3: Finalize Round (Cutoff, Percentiles, Rollover) ─

    @Transactional
    public FinalizeRoundResponse finalizeRound(Long roundId, String callerRole) {
        requireAdmin(callerRole);

        // 1. Fetch round details from Drive Service
        Map<?, ?> currentRoundData = fetchRoundDataRequired(roundId);

        double cutoff = currentRoundData.get("cutoffScore") != null
                ? ((Number) currentRoundData.get("cutoffScore")).doubleValue()
                : 0.0;
        Long driveId = currentRoundData.get("driveId") != null
                ? ((Number) currentRoundData.get("driveId")).longValue()
                : null;
        int currentRoundNumber = currentRoundData.get("roundNumber") != null
                ? ((Number) currentRoundData.get("roundNumber")).intValue()
                : 1;

        // 2 & 3. Load results; fail 400 if none
        List<Result> results = resultRepository.findByRoundId(roundId);
        if (results.isEmpty()) {
            throw new BadRequestException("No results found for this round.");
        }

        int pendingReviews = (int) results.stream()
                .filter(r -> !r.isSubjectiveReviewed())
                .count();

        int n = results.size();

        // Check if next round exists in the same drive
        Long nextRoundId = null;
        if (driveId != null) {
            try {
                List<?> allRounds = restTemplate.getForObject(
                        driveUrl + "/api/v1/drives/" + driveId + "/rounds",
                        List.class);
                if (allRounds != null) {
                    for (Object rObj : allRounds) {
                        Map<?, ?> roundMap = (Map<?, ?>) rObj;
                        if (roundMap.get("roundNumber") != null
                                && ((Number) roundMap.get("roundNumber")).intValue() == currentRoundNumber + 1
                                && roundMap.get("id") != null) {
                            nextRoundId = ((Number) roundMap.get("id")).longValue();
                            break;
                        }
                    }
                }
            } catch (Exception e) {
                System.err.println("Warning: Could not fetch rounds for drive " + driveId + ": " + e.getMessage());
            }
        }

        int advanced = 0;
        int eliminated = 0;
        List<FinalizeRoundResponse.FailureItem> failures = new ArrayList<>();

        // 4 & 5. Compute percentile (2 decimals HALF_UP) & update Result.status
        for (Result r : results) {
            double score = r.getTotalScore() != null ? r.getTotalScore() : 0.0;
            long countLower = results.stream()
                    .filter(other -> (other.getTotalScore() != null ? other.getTotalScore() : 0.0) < score)
                    .count();
            double rawPercentile = ((double) countLower / n) * 100.0;
            double roundedPercentile = BigDecimal.valueOf(rawPercentile)
                    .setScale(2, RoundingMode.HALF_UP)
                    .doubleValue();

            boolean isQualified = score >= cutoff;
            ResultStatus newStatus = isQualified ? ResultStatus.ADVANCED : ResultStatus.ELIMINATED;

            r.setPercentile(roundedPercentile);
            r.setStatus(newStatus);
            if (r.getDriveId() == null && driveId != null) {
                r.setDriveId(driveId);
            }
            if (isQualified) {
                advanced++;
            } else {
                eliminated++;
            }
        }
        resultRepository.saveAll(results);

        // 6, 7, 8 & 9. Update enrollment status, enroll ADVANCED in next round, notify (deduped)
        String notifTitle = "Round " + currentRoundNumber + " Results Published";
        String notifType = "ROUND_RESULTS_" + roundId;

        for (Result r : results) {
            boolean isQualified = r.getStatus() == ResultStatus.ADVANCED;
            String enrollmentStatus = isQualified ? "ADVANCED" : "ELIMINATED";

            try {
                updateRoundEnrollmentStatus(r.getStudentId(), roundId, enrollmentStatus, callerRole);

                if (isQualified && nextRoundId != null && driveId != null) {
                    enrollIntoNextRound(r.getStudentId(), driveId, nextRoundId, callerRole);
                }
            } catch (Exception e) {
                failures.add(new FinalizeRoundResponse.FailureItem(
                        r.getStudentId(),
                        e.getMessage() != null ? e.getMessage() : "Enrollment update failed"));
            }

            if (!notificationRepository.existsByUserIdAndType(r.getStudentId(), notifType)) {
                String msg = "Total Score: " + formatScore(r.getTotalScore())
                        + ", Percentile: " + String.format(Locale.US, "%.2f", r.getPercentile()) + "%. "
                        + (isQualified
                            ? "You have advanced to the next round."
                            : "You did not meet the cutoff for this round.");
                createNotification(r.getStudentId(), notifTitle, msg, notifType);
            }
        }

        FinalizeRoundResponse resp = new FinalizeRoundResponse();
        resp.setRoundId(roundId);
        resp.setTotalCandidates(n);
        resp.setAdvanced(advanced);
        resp.setEliminated(eliminated);
        resp.setPendingReviews(pendingReviews);
        resp.setNextRoundExists(nextRoundId != null);
        resp.setFailures(failures);
        return resp;
    }

    // ── 1.4a: Release Answer Key ─────────────────────────

    @Transactional
    public ReleaseKeyResponse releaseResultKey(Long roundId, String callerRole) {
        requireAdmin(callerRole);

        List<Result> results = resultRepository.findByRoundId(roundId);
        if (results.isEmpty()) {
            throw new BadRequestException("No results found for this round.");
        }

        results.forEach(r -> r.setResultKeyReleased(true));
        resultRepository.saveAll(results);

        Map<?, ?> roundData = fetchRoundDataSafe(roundId);
        String roundLabel = "Round " + roundId;
        if (roundData != null) {
            Object rn = roundData.get("roundNumber");
            Object rt = roundData.get("title");
            if (rn != null && rt != null) {
                roundLabel = "Round " + rn + " (" + rt + ")";
            } else if (rt != null) {
                roundLabel = rt.toString();
            }
        }

        String notifType = "ANSWER_KEY_" + roundId;
        String message = "The answer key for " + roundLabel + " has been released.";

        for (Result r : results) {
            if (!notificationRepository.existsByUserIdAndType(r.getStudentId(), notifType)) {
                createNotification(r.getStudentId(), "Answer Key Released", message, notifType);
            }
        }

        return new ReleaseKeyResponse(roundId, results.size());
    }

    // ── 1.4b: Student Results Across Rounds ──────────────

    public List<StudentResultItemDto> getResultsForStudent(
            Long studentId, String callerUserId, String callerRole) {
        if (!"STUDENT".equals(callerRole)
                || callerUserId == null
                || !studentId.toString().equals(callerUserId)) {
            throw new AccessDeniedException("Access denied.");
        }

        List<Result> results = resultRepository.findByStudentIdOrderByCreatedAtDesc(studentId);
        Map<Long, Map<?, ?>> roundCache = new HashMap<>();
        Map<Long, Map<?, ?>> driveCache = new HashMap<>();

        return results.stream().map(r -> {
            Map<?, ?> roundData = roundCache.computeIfAbsent(
                    r.getRoundId(), this::fetchRoundDataSafe);

            Long driveId = r.getDriveId();
            if (driveId == null && roundData != null && roundData.get("driveId") != null) {
                driveId = ((Number) roundData.get("driveId")).longValue();
            }

            Map<?, ?> driveData = driveId != null
                    ? driveCache.computeIfAbsent(driveId, this::fetchDriveDataSafe)
                    : null;

            StudentResultItemDto dto = new StudentResultItemDto();
            dto.setResultId(r.getId());
            dto.setDriveId(driveId);
            dto.setDriveTitle(driveData != null && driveData.get("title") != null
                    ? driveData.get("title").toString()
                    : null);
            dto.setRoundId(r.getRoundId());
            dto.setRoundTitle(roundData != null && roundData.get("title") != null
                    ? roundData.get("title").toString()
                    : null);
            dto.setRoundNumber(roundData != null && roundData.get("roundNumber") != null
                    ? ((Number) roundData.get("roundNumber")).intValue()
                    : null);
            dto.setMcqScore(r.getMcqScore());
            dto.setCodingScore(r.getCodingScore() != null ? r.getCodingScore() : 0.0);
            dto.setSubjectiveScore(r.getSubjectiveScore());
            dto.setTotalScore(r.getTotalScore());
            dto.setPercentile(r.getPercentile());
            dto.setStatus(r.getStatus() != null ? r.getStatus() : ResultStatus.UNDER_REVIEW);
            dto.setResultKeyReleased(r.isResultKeyReleased());
            return dto;
        }).collect(Collectors.toList());
    }

    // ── 1.4c: Student Answer Key View ────────────────────

    public List<AnswerKeyQuestionDto> getAnswerKey(
            Long resultId, String callerUserId, String callerRole) {
        Result result = resultRepository.findById(resultId)
                .orElseThrow(() -> new ResourceNotFoundException("Result not found: " + resultId));

        if (!"STUDENT".equals(callerRole)
                || callerUserId == null
                || !result.getStudentId().toString().equals(callerUserId)) {
            throw new AccessDeniedException("Access denied.");
        }

        if (!result.isResultKeyReleased()) {
            throw new AccessDeniedException("Answer key has not been released yet.");
        }

        Long driveId = resolveDriveId(result);
        List<Map<?, ?>> questions = fetchRoundQuestions(driveId, result.getRoundId());
        Map<Long, Map<?, ?>> responseMap = indexResponsesByQuestionId(
                fetchSessionResponses(result.getSessionId()));
        Map<Long, SubjectiveReview> reviewMap = subjectiveReviewRepository.findByResultId(resultId)
                .stream()
                .collect(Collectors.toMap(SubjectiveReview::getQuestionId, r -> r, (a, b) -> b));

        List<AnswerKeyQuestionDto> items = new ArrayList<>();
        for (Map<?, ?> q : questions) {
            if (q.get("id") == null) continue;
            Long qId = ((Number) q.get("id")).longValue();
            String qType = q.get("questionType") != null ? q.get("questionType").toString().toUpperCase() : "MCQ";
            Map<?, ?> resp = responseMap.get(qId);
            SubjectiveReview review = reviewMap.get(qId);

            AnswerKeyQuestionDto dto = new AnswerKeyQuestionDto();
            dto.setQuestionId(qId);
            dto.setQuestionText(q.get("questionText") != null ? q.get("questionText").toString() : "");
            dto.setQuestionType(qType);
            dto.setMarks(q.get("marks") != null ? ((Number) q.get("marks")).doubleValue() : 0.0);

            if ("MCQ".equals(qType)) {
                Map<String, String> options = new LinkedHashMap<>();
                if (q.get("optionA") != null) options.put("A", q.get("optionA").toString());
                if (q.get("optionB") != null) options.put("B", q.get("optionB").toString());
                if (q.get("optionC") != null) options.put("C", q.get("optionC").toString());
                if (q.get("optionD") != null) options.put("D", q.get("optionD").toString());
                dto.setOptions(options);

                String correct = q.get("correctOption") != null ? q.get("correctOption").toString() : null;
                String selected = resp != null && resp.get("selectedOption") != null
                        ? resp.get("selectedOption").toString()
                        : null;
                dto.setCorrectOption(correct);
                dto.setSelectedOption(selected);
                dto.setIsCorrect(selected != null && selected.equalsIgnoreCase(correct));
            } else {
                boolean isCoding = "CODING".equals(qType);
                dto.setSubjectiveAnswer(resp != null && resp.get("subjectiveAnswer") != null
                        ? resp.get("subjectiveAnswer").toString()
                        : null);
                dto.setCodeLanguage(isCoding
                        && resp != null && resp.get("codeLanguage") != null
                        ? resp.get("codeLanguage").toString()
                        : null);
                dto.setAutoGraded(isCoding);
                if (isCoding) {
                    Boolean passedAll = parseBoolean(resp != null ? resp.get("passedAllTestCases") : null);
                    dto.setPassedAllTestCases(passedAll);
                    dto.setPassedTestCases(parseInteger(resp != null ? resp.get("passedTestCases") : null));
                    dto.setTotalTestCases(parseInteger(resp != null ? resp.get("totalTestCases") : null));
                    dto.setMarksAwarded(Boolean.TRUE.equals(passedAll) ? dto.getMarks() : 0.0);
                } else {
                    dto.setMarksAwarded(review != null ? review.getMarksAwarded() : null);
                }
            }
            items.add(dto);
        }
        return items;
    }

    // ── 1.5: Notifications ───────────────────────────────

    public List<NotificationResponse> getNotifications(Long userId) {
        List<Notification> notifications =
                notificationRepository.findByUserIdOrderByCreatedAtDesc(userId);
        if (notifications == null || notifications.isEmpty()) {
            return Collections.emptyList();
        }
        return notifications.stream()
                .map(this::mapNotificationToResponse)
                .collect(Collectors.toList());
    }

    @Transactional
    public NotificationResponse markNotificationRead(Long notificationId, Long callerUserId) {
        Notification notification = notificationRepository
                .findByIdAndUserId(notificationId, callerUserId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Notification not found: " + notificationId));
        notification.setRead(true);
        return mapNotificationToResponse(notificationRepository.save(notification));
    }

    @Transactional
    public void markAllNotificationsRead(Long callerUserId) {
        List<Notification> unread = notificationRepository.findByUserIdAndReadFalse(callerUserId);
        if (unread.isEmpty()) {
            return;
        }
        unread.forEach(n -> n.setRead(true));
        notificationRepository.saveAll(unread);
    }

    // ── Private Helpers ──────────────────────────────────

    private void requireAdmin(String callerRole) {
        if (!"COMPANY_ADMIN".equals(callerRole) && !"SUPER_ADMIN".equals(callerRole)) {
            throw new AccessDeniedException("Access denied.");
        }
    }

    private List<Map<?, ?>> fetchSessionResponses(Long sessionId) {
        List<?> rawResponses = restTemplate.getForObject(
                examUrl + "/api/v1/session/" + sessionId + "/responses",
                List.class);
        return rawResponses != null
                ? rawResponses.stream().map(r -> (Map<?, ?>) r).collect(Collectors.toList())
                : Collections.emptyList();
    }

    private Map<Long, Map<?, ?>> indexResponsesByQuestionId(List<Map<?, ?>> responses) {
        Map<Long, Map<?, ?>> map = new HashMap<>();
        for (Map<?, ?> r : responses) {
            if (r.get("questionId") != null) {
                map.put(((Number) r.get("questionId")).longValue(), r);
            }
        }
        return map;
    }

    private Map<?, ?> fetchRoundDataRequired(Long roundId) {
        Map<?, ?> data = restTemplate.getForObject(
                driveUrl + "/api/v1/drives/0/rounds/" + roundId,
                Map.class);
        if (data == null) {
            throw new ResourceNotFoundException("Round not found with id: " + roundId);
        }
        return data;
    }

    private Map<?, ?> fetchRoundDataSafe(Long roundId) {
        try {
            return restTemplate.getForObject(
                    driveUrl + "/api/v1/drives/0/rounds/" + roundId,
                    Map.class);
        } catch (Exception e) {
            return null;
        }
    }

    private Map<?, ?> fetchDriveDataSafe(Long driveId) {
        try {
            return restTemplate.getForObject(
                    driveUrl + "/api/v1/drives/" + driveId,
                    Map.class);
        } catch (Exception e) {
            return null;
        }
    }

    private Long resolveDriveId(Result result) {
        if (result.getDriveId() != null) {
            return result.getDriveId();
        }
        Map<?, ?> roundData = fetchRoundDataSafe(result.getRoundId());
        if (roundData != null && roundData.get("driveId") != null) {
            return ((Number) roundData.get("driveId")).longValue();
        }
        return 0L;
    }

    private List<Map<?, ?>> fetchRoundQuestions(Long driveId, Long roundId) {
        List<?> rawQuestions = restTemplate.getForObject(
                driveUrl + "/api/v1/drives/" + (driveId != null ? driveId : 0L)
                        + "/rounds/" + roundId + "/questions",
                List.class);
        return rawQuestions != null
                ? rawQuestions.stream().map(q -> (Map<?, ?>) q).collect(Collectors.toList())
                : Collections.emptyList();
    }

    private List<Map<?, ?>> fetchRoundQuestionsSafe(Long driveId, Long roundId) {
        try {
            return fetchRoundQuestions(driveId, roundId);
        } catch (Exception e) {
            return Collections.emptyList();
        }
    }

    private void updateRoundEnrollmentStatus(
            Long studentId, Long roundId, String newStatus, String callerRole) {
        List<?> enrollments = restTemplate.getForObject(
                enrollmentUrl + "/api/v1/enrollment/student/" + studentId,
                List.class);
        if (enrollments == null) {
            throw new RuntimeException("No enrollments found for student " + studentId);
        }

        Long enrollmentId = null;
        for (Object e : enrollments) {
            Map<?, ?> enrollment = (Map<?, ?>) e;
            if (enrollment.get("roundId") != null
                    && ((Number) enrollment.get("roundId")).longValue() == roundId
                    && enrollment.get("id") != null) {
                enrollmentId = ((Number) enrollment.get("id")).longValue();
                break;
            }
        }
        if (enrollmentId == null) {
            throw new RuntimeException(
                    "Enrollment not found for student " + studentId + " in round " + roundId);
        }

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-User-Role", callerRole);
        HttpEntity<Map<String, String>> entity =
                new HttpEntity<>(Map.of("status", newStatus), headers);

        restTemplate.exchange(
                enrollmentUrl + "/api/v1/enrollment/" + enrollmentId + "/status",
                HttpMethod.PUT,
                entity,
                Map.class);
    }

    private void enrollIntoNextRound(
            Long studentId, Long driveId, Long nextRoundId, String callerRole) {
        Map<String, Object> enrollBody = Map.of(
                "studentId", studentId,
                "driveId", driveId,
                "roundId", nextRoundId);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-User-Role", callerRole);
        headers.set("X-User-Id", "1");
        HttpEntity<Map<String, Object>> enrollEntity = new HttpEntity<>(enrollBody, headers);

        restTemplate.postForObject(
                enrollmentUrl + "/api/v1/enrollment/drive/" + driveId + "/students",
                enrollEntity,
                Map.class);
    }

    private void createNotification(Long userId, String title, String message, String type) {
        Notification n = new Notification();
        n.setUserId(userId);
        n.setTitle(title);
        n.setMessage(message);
        n.setType(type != null ? type : "INFO");
        n.setRead(false);
        notificationRepository.save(n);
    }

    private String formatScore(Double val) {
        if (val == null) return "0";
        if (val == Math.floor(val)) {
            return String.valueOf(val.longValue());
        }
        return BigDecimal.valueOf(val).setScale(2, RoundingMode.HALF_UP).toPlainString();
    }

    private Boolean parseBoolean(Object val) {
        if (val == null) return null;
        if (val instanceof Boolean b) return b;
        return Boolean.parseBoolean(val.toString());
    }

    private Integer parseInteger(Object val) {
        if (val == null) return null;
        if (val instanceof Number n) return n.intValue();
        try {
            return Integer.parseInt(val.toString());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private String formatMax(double val) {
        return val == Math.floor(val) ? String.valueOf((long) val) : String.valueOf(val);
    }

    private ResultResponse mapToResponse(Result r) {
        ResultResponse resp = new ResultResponse();
        resp.setId(r.getId());
        resp.setStudentId(r.getStudentId());
        resp.setRoundId(r.getRoundId());
        resp.setDriveId(r.getDriveId());
        resp.setSessionId(r.getSessionId());
        resp.setMcqScore(r.getMcqScore());
        resp.setCodingScore(r.getCodingScore() != null ? r.getCodingScore() : 0.0);
        resp.setSubjectiveScore(r.getSubjectiveScore());
        resp.setTotalScore(r.getTotalScore());
        resp.setPercentile(r.getPercentile());
        resp.setSubjectiveReviewed(r.isSubjectiveReviewed());
        resp.setResultKeyReleased(r.isResultKeyReleased());
        resp.setStatus(r.getStatus() != null ? r.getStatus() : ResultStatus.UNDER_REVIEW);
        resp.setCreatedAt(r.getCreatedAt());
        return resp;
    }

    private NotificationResponse mapNotificationToResponse(Notification n) {
        NotificationResponse resp = new NotificationResponse();
        resp.setId(n.getId());
        resp.setUserId(n.getUserId());
        resp.setTitle(n.getTitle());
        resp.setMessage(n.getMessage());
        resp.setType(n.getType() != null ? n.getType() : "INFO");
        resp.setRead(n.isRead());
        resp.setCreatedAt(n.getCreatedAt());
        return resp;
    }
}
