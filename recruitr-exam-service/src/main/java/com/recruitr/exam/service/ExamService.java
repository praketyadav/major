package com.recruitr.exam.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.recruitr.exam.dto.*;
import com.recruitr.exam.exception.*;
import com.recruitr.exam.model.*;
import com.recruitr.exam.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestTemplate;

import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ExamService {

    private final ExamSessionRepository sessionRepository;
    private final ResponseRepository responseRepository;
    private final AttemptLogRepository attemptLogRepository;
    private final RestTemplate restTemplate;
    private final CodeExecutionService codeExecutionService;
    private final ObjectMapper objectMapper;

    @Value("${services.enrollment-url}")
    private String enrollmentUrl;

    @Value("${services.drive-url}")
    private String driveUrl;

    @Value("${services.results-url}")
    private String resultsUrl;

    // ── Start or Resume Exam ─────────────────────────────

    @Transactional
    public StartExamResponse startExam(StartExamRequest request) {
        return startExam(request, null, null);
    }

    @Transactional
    public StartExamResponse startExam(
            StartExamRequest request, String headerUserId, String callerRole) {

        Long studentId = resolveAndValidateStudentId(
                request.getStudentId(), headerUserId, callerRole);
        Long roundId = request.getRoundId();

        // 1. Check existing session first (supports resume if IN_PROGRESS)
        Optional<ExamSession> existingOpt = sessionRepository
                .findByStudentIdAndRoundId(studentId, roundId);

        if (existingOpt.isPresent()) {
            ExamSession existing = existingOpt.get();
            if (existing.getStatus() == SessionStatus.SUBMITTED
                    || existing.getStatus() == SessionStatus.AUTO_SUBMITTED) {
                throw new ConflictException(
                        "Attempt already submitted for this student "
                                + "and round. Re-attempting is not allowed.");
            }
        }

        // 2. Check eligibility via Enrollment Service
        String eligibilityUrl = enrollmentUrl
                + "/api/v1/eligibility/check?studentId="
                + studentId
                + "&roundId=" + roundId;

        Map<?, ?> eligibility = restTemplate.getForObject(
                eligibilityUrl, Map.class);

        if (eligibility == null
                || !Boolean.TRUE.equals(eligibility.get("eligible"))) {
            String reason = eligibility != null
                    ? (String) eligibility.get("reason")
                    : "Eligibility check failed";
            throw new AccessDeniedException(
                    "Student is not eligible: " + reason);
        }

        // 3. Fetch round details from Drive Service
        Map<?, ?> roundData = fetchRoundData(roundId);

        Integer durationMinutes = roundData != null
                && roundData.get("durationMinutes") != null
                ? ((Number) roundData.get("durationMinutes")).intValue()
                : 60;

        Long driveId = roundData != null && roundData.get("driveId") != null
                ? ((Number) roundData.get("driveId")).longValue()
                : null;

        String roundTitle = roundData != null && roundData.get("title") != null
                ? roundData.get("title").toString()
                : "Round " + roundId;

        // 4. Fetch and deterministically shuffle questions
        List<QuestionDto> questionDtos = fetchAndShuffleQuestions(
                studentId, roundId, driveId);

        // 5. Create new session or resume existing IN_PROGRESS session
        ExamSession session;
        List<StudentResponseDto> savedResponses;
        if (existingOpt.isPresent()) {
            session = existingOpt.get();
            savedResponses = responseRepository.findBySessionId(session.getId())
                    .stream()
                    .map(this::mapResponseToDto)
                    .collect(Collectors.toList());
        } else {
            ExamSession newSession = new ExamSession();
            newSession.setStudentId(studentId);
            newSession.setRoundId(roundId);
            newSession.setStatus(SessionStatus.IN_PROGRESS);
            newSession.setTabSwitchCount(0);
            newSession.setFullscreenExitCount(0);
            session = sessionRepository.saveAndFlush(newSession);
            savedResponses = Collections.emptyList();

            logEvent(session.getId(), EventType.EXAM_STARTED,
                    "Exam started for student " + studentId);
        }

        // 6. Build response
        StartExamResponse response = new StartExamResponse();
        response.setSessionId(session.getId());
        response.setRoundId(roundId);
        response.setDriveId(driveId);
        response.setRoundTitle(roundTitle);
        response.setDurationMinutes(durationMinutes);
        response.setStartedAt(session.getStartedAt());
        response.setStatus(session.getStatus());
        response.setTabSwitchCount(session.getTabSwitchCount());
        response.setFullscreenExitCount(session.getFullscreenExitCount());
        response.setQuestions(questionDtos);
        response.setSavedResponses(savedResponses);
        return response;
    }

    // ── Get Shuffled Questions for Session ───────────────

    public List<QuestionDto> getQuestionsForSession(
            Long sessionId, String headerUserId, String callerRole) {
        ExamSession session = getSession(sessionId);
        validateSessionOwner(session, headerUserId, callerRole);
        Map<?, ?> roundData = fetchRoundData(session.getRoundId());
        Long driveId = roundData != null && roundData.get("driveId") != null
                ? ((Number) roundData.get("driveId")).longValue()
                : null;
        return fetchAndShuffleQuestions(
                session.getStudentId(), session.getRoundId(), driveId);
    }

    // ── Get Sessions for Student ─────────────────────────

    public List<ExamSession> getSessionsForStudent(
            String headerUserId, String callerRole) {
        Long studentId = resolveAndValidateStudentId(null, headerUserId, callerRole);
        return sessionRepository.findByStudentId(studentId);
    }

    // ── Save / Upsert Single Response ────────────────────

    @Transactional
    public StudentResponseDto saveResponse(
            Long sessionId, StudentResponseDto dto,
            String headerUserId, String callerRole) {
        if (dto == null || dto.getQuestionId() == null) {
            throw new BadRequestException("questionId is required");
        }
        ExamSession session = findActiveSession(sessionId);
        validateSessionOwner(session, headerUserId, callerRole);

        StudentResponseDto saved = upsertResponse(sessionId, dto);
        if (saved == null) {
            StudentResponseDto cleared = new StudentResponseDto();
            cleared.setQuestionId(dto.getQuestionId());
            return cleared;
        }
        return saved;
    }

    // ── Run Code for CODING Question ─────────────────────

    @Transactional
    public RunCodeResponse runCode(
            Long sessionId,
            RunCodeRequest request,
            String headerUserId,
            String callerRole) {
        ExamSession session = findActiveSession(sessionId);
        validateSessionOwner(session, headerUserId, callerRole);

        // Auto-save latest code and language to student response
        StudentResponseDto saveDto = new StudentResponseDto();
        saveDto.setQuestionId(request.getQuestionId());
        saveDto.setSubjectiveAnswer(request.getSourceCode());
        saveDto.setCodeLanguage(request.getLanguage());
        upsertResponse(sessionId, saveDto);

        Map<?, ?> roundData = fetchRoundData(session.getRoundId());
        Long driveId = roundData != null && roundData.get("driveId") != null
                ? ((Number) roundData.get("driveId")).longValue()
                : null;

        List<Map<?, ?>> questions = fetchRoundRawQuestions(session.getRoundId(), driveId);
        Map<?, ?> targetQuestion = questions.stream()
                .filter(q -> q.get("id") != null
                        && Long.valueOf(q.get("id").toString()).equals(request.getQuestionId()))
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Question not found in round: " + request.getQuestionId()));

        List<TestCaseDto> visibleCases = extractVisibleTestCases(
                targetQuestion.get("testCasesJson"));

        RunCodeResponse runResult = codeExecutionService.runAgainstTestCases(
                request.getLanguage(),
                request.getSourceCode(),
                visibleCases,
                request.getCustomInput());

        // Persist test-case execution outcome when running against sample test cases (not custom input)
        if (request.getCustomInput() == null) {
            responseRepository.findBySessionIdAndQuestionId(sessionId, request.getQuestionId())
                    .ifPresent(resp -> {
                        boolean passedAll = "ALL_PASSED".equals(runResult.getOverallStatus());
                        resp.setPassedAllTestCases(passedAll);
                        resp.setPassedTestCases(runResult.getPassedCount());
                        resp.setTotalTestCases(runResult.getTotalCount());
                        responseRepository.save(resp);
                    });
        }

        return runResult;
    }

    // ── Process Warning ──────────────────────────────────

    @Transactional
    public WarningResponse processWarning(
            Long sessionId, WarningRequest request) {
        return processWarning(sessionId, request, null, null);
    }

    @Transactional
    public WarningResponse processWarning(
            Long sessionId, WarningRequest request,
            String headerUserId, String callerRole) {

        ExamSession session = findActiveSession(sessionId);
        validateSessionOwner(session, headerUserId, callerRole);

        String type = request != null ? request.resolveType() : null;
        if (type == null || type.isBlank()) {
            throw new BadRequestException("Violation type is required");
        }
        String extraMeta = (request.getMetadata() != null && !request.getMetadata().isBlank())
                ? " (" + request.getMetadata() + ")"
                : "";

        if ("TAB_SWITCH".equals(type) || "TAB_SWITCHED".equals(type)) {
            session.setTabSwitchCount(session.getTabSwitchCount() + 1);
            logEvent(sessionId, EventType.TAB_SWITCHED,
                    "Tab switch #" + session.getTabSwitchCount() + extraMeta);
        } else if ("FULLSCREEN_EXIT".equals(type)) {
            session.setFullscreenExitCount(session.getFullscreenExitCount() + 1);
            logEvent(sessionId, EventType.FULLSCREEN_EXIT,
                    "Fullscreen exit #" + session.getFullscreenExitCount() + extraMeta);
        } else {
            throw new BadRequestException("Unsupported violation type: " + type);
        }

        int totalWarnings = session.getTabSwitchCount()
                + session.getFullscreenExitCount();

        logEvent(sessionId, EventType.WARNING_ISSUED,
                "Total warnings: " + totalWarnings);

        sessionRepository.save(session);

        WarningResponse response = new WarningResponse();
        response.setSessionId(sessionId);
        response.setTabSwitchCount(session.getTabSwitchCount());
        response.setFullscreenExitCount(session.getFullscreenExitCount());
        response.setTotalWarnings(totalWarnings);

        // Auto-submit if 3 or more total warnings
        if (totalWarnings >= 3) {
            autoSubmit(session);
            response.setAutoSubmitted(true);
            response.setMessage(
                    "Exam auto-submitted due to repeated integrity violations.");
        } else {
            response.setAutoSubmitted(false);
            response.setMessage("Warning recorded. "
                    + (3 - totalWarnings)
                    + " warning(s) remaining before auto-submit.");
        }

        return response;
    }

    // ── Submit Exam ──────────────────────────────────────

    @Transactional
    public SubmitExamResponse submitExam(
            Long sessionId, SubmitExamRequest request) {
        return submitExam(sessionId, request, null, null);
    }

    @Transactional
    public SubmitExamResponse submitExam(
            Long sessionId, SubmitExamRequest request,
            String headerUserId, String callerRole) {

        ExamSession session = sessionRepository
                .findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Session not found: " + sessionId));

        validateSessionOwner(session, headerUserId, callerRole);

        if (session.getStatus() == SessionStatus.SUBMITTED
                || session.getStatus() == SessionStatus.AUTO_SUBMITTED) {
            throw new ConflictException(
                    "Exam has already been submitted.");
        }

        // Upsert any final responses passed in the submit payload
        if (request != null && request.getResponses() != null) {
            for (StudentResponseDto r : request.getResponses()) {
                if (r.getQuestionId() != null) {
                    upsertResponse(sessionId, r);
                }
            }
        }

        // Evaluate any pending CODING responses before scoring
        evaluatePendingCodingResponses(session);

        // Update session
        session.setStatus(SessionStatus.SUBMITTED);
        session.setSubmittedAt(LocalDateTime.now());
        sessionRepository.save(session);

        logEvent(sessionId, EventType.SUBMITTED,
                "Student submitted the exam manually.");

        markEnrollmentCompleted(session.getStudentId(), session.getRoundId());
        triggerScoring(session);

        SubmitExamResponse response = new SubmitExamResponse();
        response.setMessage("Exam submitted successfully.");
        response.setSubmittedAt(session.getSubmittedAt());
        response.setSessionId(sessionId);
        return response;
    }

    // ── Get Session ──────────────────────────────────────

    public ExamSession getSession(Long sessionId) {
        return sessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Session not found: " + sessionId));
    }

    // ── Get Responses for Session ────────────────────────

    public List<Response> getResponsesForSession(Long sessionId) {
        return responseRepository.findBySessionId(sessionId);
    }

    // ── Private Helpers ──────────────────────────────────

    private Long resolveAndValidateStudentId(
            Long bodyStudentId, String headerUserId, String callerRole) {
        if (callerRole != null && !callerRole.isBlank()
                && !"STUDENT".equals(callerRole)
                && !"SUPER_ADMIN".equals(callerRole)) {
            throw new AccessDeniedException(
                    "Only students can access exam sessions");
        }
        if ("STUDENT".equals(callerRole)) {
            if (headerUserId == null || headerUserId.isBlank()) {
                throw new AccessDeniedException("Missing user identity header");
            }
            Long authStudentId = Long.parseLong(headerUserId);
            if (bodyStudentId != null && !bodyStudentId.equals(authStudentId)) {
                throw new AccessDeniedException(
                        "Students cannot access another student's exam session");
            }
            return authStudentId;
        }
        if (bodyStudentId != null) {
            return bodyStudentId;
        }
        if (headerUserId != null && !headerUserId.isBlank()) {
            return Long.parseLong(headerUserId);
        }
        throw new BadRequestException("Student ID is required");
    }

    private void validateSessionOwner(
            ExamSession session, String headerUserId, String callerRole) {
        if (callerRole != null && !callerRole.isBlank()) {
            if ("STUDENT".equals(callerRole)) {
                if (headerUserId == null || headerUserId.isBlank()
                        || !session.getStudentId().equals(Long.parseLong(headerUserId))) {
                    throw new AccessDeniedException(
                            "You are not authorized to access this exam session");
                }
            } else if (!"SUPER_ADMIN".equals(callerRole)) {
                throw new AccessDeniedException(
                        "Not authorized to access this exam session");
            }
        }
    }

    private Map<?, ?> fetchRoundData(Long roundId) {
        try {
            return restTemplate.getForObject(
                    driveUrl + "/api/v1/rounds/" + roundId, Map.class);
        } catch (HttpClientErrorException.NotFound ex) {
            throw new ResourceNotFoundException("Round not found: " + roundId);
        }
    }

    private List<Map<?, ?>> fetchRoundRawQuestions(Long roundId, Long driveId) {
        String questionsUrl = driveUrl
                + "/api/v1/drives/"
                + (driveId != null ? driveId : "0")
                + "/rounds/" + roundId
                + "/questions";

        List<?> rawQuestions = restTemplate.getForObject(
                questionsUrl, List.class);

        return rawQuestions != null
                ? rawQuestions.stream()
                        .map(q -> (Map<?, ?>) q)
                        .collect(Collectors.toList())
                : new ArrayList<>();
    }

    private List<TestCaseDto> extractAllTestCases(Object testCasesJsonObj) {
        if (testCasesJsonObj == null) {
            return Collections.emptyList();
        }
        String json = testCasesJsonObj.toString().trim();
        if (json.isEmpty()) {
            return Collections.emptyList();
        }
        try {
            return objectMapper.readValue(
                    json, new TypeReference<List<TestCaseDto>>() {});
        } catch (Exception e) {
            System.err.println("Warning: Could not parse testCasesJson: " + e.getMessage());
            return Collections.emptyList();
        }
    }

    private List<TestCaseDto> extractVisibleTestCases(Object testCasesJsonObj) {
        return extractAllTestCases(testCasesJsonObj).stream()
                .filter(tc -> !tc.isHidden())
                .collect(Collectors.toList());
    }

    private List<QuestionDto> fetchAndShuffleQuestions(
            Long studentId, Long roundId, Long driveId) {
        List<Map<?, ?>> questions = fetchRoundRawQuestions(roundId, driveId);

        // Shuffle deterministically using Fisher-Yates seeded with studentId
        List<Map<?, ?>> shuffled = new ArrayList<>(questions);
        Random rng = new Random(studentId);
        for (int i = shuffled.size() - 1; i > 0; i--) {
            int j = rng.nextInt(i + 1);
            Map<?, ?> temp = shuffled.get(i);
            shuffled.set(i, shuffled.get(j));
            shuffled.set(j, temp);
        }

        // Map to DTO — strip correctOption and hidden test cases
        return shuffled.stream()
                .map(q -> {
                    QuestionDto dto = new QuestionDto();
                    if (q.get("id") != null) {
                        dto.setId(Long.valueOf(q.get("id").toString()));
                    }
                    dto.setQuestionText((String) q.get("questionText"));
                    dto.setQuestionType(q.get("questionType") != null
                            ? q.get("questionType").toString()
                            : null);
                    dto.setOptionA((String) q.get("optionA"));
                    dto.setOptionB((String) q.get("optionB"));
                    dto.setOptionC((String) q.get("optionC"));
                    dto.setOptionD((String) q.get("optionD"));
                    if (q.get("marks") != null) {
                        dto.setMarks(Double.valueOf(q.get("marks").toString()));
                    }
                    dto.setTags((String) q.get("tags"));
                    dto.setStarterCode(q.get("starterCode") != null
                            ? q.get("starterCode").toString()
                            : null);
                    dto.setSampleTestCases(extractVisibleTestCases(q.get("testCasesJson")));
                    // correctOption and hidden test cases intentionally excluded
                    return dto;
                })
                .collect(Collectors.toList());
    }

    private StudentResponseDto upsertResponse(
            Long sessionId, StudentResponseDto dto) {
        boolean hasMcq = dto.getSelectedOption() != null
                && !dto.getSelectedOption().isBlank();
        boolean hasSubj = dto.getSubjectiveAnswer() != null
                && !dto.getSubjectiveAnswer().isBlank();

        Optional<Response> existingOpt = responseRepository
                .findBySessionIdAndQuestionId(sessionId, dto.getQuestionId());

        if (!hasMcq && !hasSubj) {
            existingOpt.ifPresent(responseRepository::delete);
            return null;
        }

        boolean isNew = existingOpt.isEmpty();
        Response resp = existingOpt.orElseGet(Response::new);
        String newSubj = hasSubj ? dto.getSubjectiveAnswer() : null;
        boolean codeChanged = isNew
                || !Objects.equals(resp.getSubjectiveAnswer(), newSubj)
                || (dto.getCodeLanguage() != null && !Objects.equals(resp.getCodeLanguage(), dto.getCodeLanguage()));

        resp.setSessionId(sessionId);
        resp.setQuestionId(dto.getQuestionId());
        resp.setSelectedOption(hasMcq ? dto.getSelectedOption().trim() : null);
        resp.setSubjectiveAnswer(newSubj);
        resp.setCodeLanguage(dto.getCodeLanguage());
        if (codeChanged) {
            resp.setPassedAllTestCases(null);
            resp.setPassedTestCases(null);
            resp.setTotalTestCases(null);
        }
        resp.setAnsweredAt(LocalDateTime.now());
        return mapResponseToDto(responseRepository.save(resp));
    }

    private StudentResponseDto mapResponseToDto(Response r) {
        StudentResponseDto dto = new StudentResponseDto();
        dto.setQuestionId(r.getQuestionId());
        dto.setSelectedOption(r.getSelectedOption());
        dto.setSubjectiveAnswer(r.getSubjectiveAnswer());
        dto.setCodeLanguage(r.getCodeLanguage());
        dto.setPassedAllTestCases(r.getPassedAllTestCases());
        dto.setPassedTestCases(r.getPassedTestCases());
        dto.setTotalTestCases(r.getTotalTestCases());
        return dto;
    }

    private ExamSession findActiveSession(Long sessionId) {
        ExamSession session = sessionRepository
                .findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Session not found: " + sessionId));
        if (session.getStatus() != SessionStatus.IN_PROGRESS) {
            throw new BadRequestException(
                    "Session is no longer active. Status: "
                            + session.getStatus());
        }
        return session;
    }

    private void autoSubmit(ExamSession session) {
        evaluatePendingCodingResponses(session);

        session.setStatus(SessionStatus.AUTO_SUBMITTED);
        session.setSubmittedAt(LocalDateTime.now());
        sessionRepository.save(session);
        logEvent(session.getId(), EventType.AUTO_SUBMITTED,
                "Auto-submitted due to warning limit reached.");

        markEnrollmentCompleted(session.getStudentId(), session.getRoundId());
        triggerScoring(session);
    }

    private void evaluatePendingCodingResponses(ExamSession session) {
        try {
            Map<?, ?> roundData = fetchRoundData(session.getRoundId());
            Long driveId = roundData != null && roundData.get("driveId") != null
                    ? ((Number) roundData.get("driveId")).longValue()
                    : null;
            List<Map<?, ?>> questions = fetchRoundRawQuestions(session.getRoundId(), driveId);

            Map<Long, Map<?, ?>> codingQuestions = new HashMap<>();
            for (Map<?, ?> q : questions) {
                if (q.get("id") == null) continue;
                String qType = q.get("questionType") != null ? q.get("questionType").toString() : "";
                if ("CODING".equalsIgnoreCase(qType)) {
                    codingQuestions.put(Long.valueOf(q.get("id").toString()), q);
                }
            }
            if (codingQuestions.isEmpty()) {
                return;
            }

            List<Response> sessionResponses = responseRepository.findBySessionId(session.getId());
            for (Response resp : sessionResponses) {
                Map<?, ?> q = codingQuestions.get(resp.getQuestionId());
                if (q == null) continue;
                String code = resp.getSubjectiveAnswer();
                if (code == null || code.isBlank()) continue;

                List<TestCaseDto> allCases = extractAllTestCases(q.get("testCasesJson"));
                boolean needsEval = resp.getPassedAllTestCases() == null
                        || (!allCases.isEmpty()
                            && (resp.getTotalTestCases() == null || resp.getTotalTestCases() < allCases.size()));
                if (!needsEval) continue;

                if (allCases.isEmpty()) {
                    resp.setPassedAllTestCases(false);
                    resp.setPassedTestCases(0);
                    resp.setTotalTestCases(0);
                    responseRepository.save(resp);
                    continue;
                }

                String lang = resp.getCodeLanguage() != null && !resp.getCodeLanguage().isBlank()
                        ? resp.getCodeLanguage()
                        : "python";
                try {
                    RunCodeResponse execResult = codeExecutionService.runAgainstTestCases(
                            lang, code, allCases, null);
                    resp.setPassedAllTestCases("ALL_PASSED".equals(execResult.getOverallStatus()));
                    resp.setPassedTestCases(execResult.getPassedCount());
                    resp.setTotalTestCases(execResult.getTotalCount());
                } catch (Exception ex) {
                    System.err.println(
                            "Warning: Coding evaluation failed for question " + resp.getQuestionId()
                                    + ": " + ex.getMessage());
                    resp.setPassedAllTestCases(false);
                    resp.setPassedTestCases(0);
                    resp.setTotalTestCases(allCases.size());
                }
                responseRepository.save(resp);
            }
        } catch (Exception e) {
            System.err.println("Warning: Could not evaluate pending coding responses: " + e.getMessage());
        }
    }

    private void triggerScoring(ExamSession session) {
        try {
            Map<String, Object> scoreRequest = Map.of(
                    "sessionId", session.getId(),
                    "studentId", session.getStudentId(),
                    "roundId", session.getRoundId());
            restTemplate.postForObject(
                    resultsUrl + "/api/v1/results/score",
                    scoreRequest, Map.class);
        } catch (Exception e) {
            System.err.println(
                    "Warning: Could not trigger scoring: " + e.getMessage());
        }
    }

    private void markEnrollmentCompleted(Long studentId, Long roundId) {
        try {
            List<?> enrollments = restTemplate.getForObject(
                    enrollmentUrl + "/api/v1/enrollment/student/" + studentId,
                    List.class);
            if (enrollments == null) {
                return;
            }
            for (Object item : enrollments) {
                Map<?, ?> enrollment = (Map<?, ?>) item;
                if (enrollment.get("roundId") != null
                        && ((Number) enrollment.get("roundId")).longValue() == roundId
                        && enrollment.get("id") != null) {
                    Long enrollmentId = ((Number) enrollment.get("id")).longValue();
                    HttpHeaders headers = new HttpHeaders();
                    headers.setContentType(MediaType.APPLICATION_JSON);
                    HttpEntity<Map<String, String>> entity = new HttpEntity<>(
                            Map.of("status", "COMPLETED"), headers);
                    restTemplate.exchange(
                            enrollmentUrl + "/api/v1/enrollment/" + enrollmentId + "/status",
                            HttpMethod.PUT,
                            entity,
                            Map.class);
                    break;
                }
            }
        } catch (Exception e) {
            System.err.println(
                    "Warning: Could not update enrollment status: " + e.getMessage());
        }
    }

    private void logEvent(
            Long sessionId, EventType eventType, String metadata) {
        AttemptLog log = new AttemptLog();
        log.setSessionId(sessionId);
        log.setEventType(eventType);
        log.setMetadata(metadata);
        attemptLogRepository.save(log);
    }
}
