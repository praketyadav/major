package com.recruitr.exam.controller;

import com.recruitr.exam.dto.*;
import com.recruitr.exam.model.ExamSession;
import com.recruitr.exam.model.Response;
import com.recruitr.exam.service.ExamService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class ExamController {

    private final ExamService examService;

    // Start or resume exam session — called by student
    @PostMapping("/exam/start")
    public ResponseEntity<StartExamResponse> startExam(
            @Valid @RequestBody StartExamRequest request,
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @RequestHeader(value = "X-User-Role", required = false) String role) {
        return ResponseEntity.ok(
                examService.startExam(request, userId, role));
    }

    // Convenience path-based start/resume endpoint
    @PostMapping("/exam/round/{roundId}/start")
    public ResponseEntity<StartExamResponse> startExamByRound(
            @PathVariable Long roundId,
            @RequestHeader("X-User-Id") String userId,
            @RequestHeader("X-User-Role") String role) {
        StartExamRequest request = new StartExamRequest();
        request.setRoundId(roundId);
        return ResponseEntity.ok(
                examService.startExam(request, userId, role));
    }

    // List exam sessions for the logged-in student
    @GetMapping("/exam/my-sessions")
    public ResponseEntity<List<ExamSession>> getMySessions(
            @RequestHeader("X-User-Id") String userId,
            @RequestHeader(value = "X-User-Role", required = false) String role) {
        return ResponseEntity.ok(
                examService.getSessionsForStudent(userId, role));
    }

    // Get deterministically shuffled questions for a session (without correctOption)
    @GetMapping({"/exam/session/{sessionId}/questions", "/session/{sessionId}/questions"})
    public ResponseEntity<List<QuestionDto>> getSessionQuestions(
            @PathVariable Long sessionId,
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @RequestHeader(value = "X-User-Role", required = false) String role) {
        return ResponseEntity.ok(
                examService.getQuestionsForSession(sessionId, userId, role));
    }

    // Save/upsert a single student response while session is IN_PROGRESS
    @RequestMapping(
            value = "/exam/session/{sessionId}/response",
            method = {RequestMethod.POST, RequestMethod.PUT})
    public ResponseEntity<StudentResponseDto> saveResponse(
            @PathVariable Long sessionId,
            @RequestBody StudentResponseDto request,
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @RequestHeader(value = "X-User-Role", required = false) String role) {
        return ResponseEntity.ok(
                examService.saveResponse(sessionId, request, userId, role));
    }

    // Run code for a CODING question against visible sample test cases or custom stdin
    @PostMapping("/exam/session/{sessionId}/run")
    public ResponseEntity<RunCodeResponse> runCode(
            @PathVariable Long sessionId,
            @Valid @RequestBody RunCodeRequest request,
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @RequestHeader(value = "X-User-Role", required = false) String role) {
        return ResponseEntity.ok(
                examService.runCode(sessionId, request, userId, role));
    }

    // Record a proctoring violation / warning event
    @PostMapping({"/exam/session/{sessionId}/warning", "/exam/session/{sessionId}/violation"})
    public ResponseEntity<WarningResponse> processWarning(
            @PathVariable Long sessionId,
            @RequestBody WarningRequest request,
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @RequestHeader(value = "X-User-Role", required = false) String role) {
        return ResponseEntity.ok(
                examService.processWarning(sessionId, request, userId, role));
    }

    // Submit exam
    @PostMapping("/exam/session/{sessionId}/submit")
    public ResponseEntity<SubmitExamResponse> submitExam(
            @PathVariable Long sessionId,
            @RequestBody(required = false) SubmitExamRequest request,
            @RequestHeader(value = "X-User-Id", required = false) String userId,
            @RequestHeader(value = "X-User-Role", required = false) String role) {
        return ResponseEntity.ok(
                examService.submitExam(sessionId, request, userId, role));
    }

    // Get session details
    @GetMapping("/session/{sessionId}")
    public ResponseEntity<ExamSession> getSession(
            @PathVariable Long sessionId) {
        return ResponseEntity.ok(
                examService.getSession(sessionId));
    }

    // Get responses for a session
    // (called internally by Results Service)
    @GetMapping("/session/{sessionId}/responses")
    public ResponseEntity<List<Response>> getResponses(
            @PathVariable Long sessionId) {
        return ResponseEntity.ok(
                examService.getResponsesForSession(sessionId));
    }
}
