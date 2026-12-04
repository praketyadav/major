package com.recruitr.exam.service;

import com.recruitr.exam.dto.RunCodeResponse;
import com.recruitr.exam.dto.TestCaseDto;
import com.recruitr.exam.dto.TestCaseResultDto;
import com.recruitr.exam.exception.BadRequestException;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.RestTemplate;

import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class CodeExecutionService {

    private static final Map<String, Integer> LANGUAGE_MAP = Map.of(
            "python", 71,
            "java", 62,
            "cpp", 54,
            "c", 50,
            "javascript", 63
    );

    private final RestTemplate restTemplate;

    @Value("${onlinecompiler.api-url}")
    private String apiUrl;

    @Value("${onlinecompiler.api-key:}")
    private String apiKey;

    @PostConstruct
    public void logConfigStatus() {
        log.info("OnlineCompiler API key configured: {}", apiKey != null && !apiKey.isBlank());
    }

    public RunCodeResponse runAgainstTestCases(
            String language,
            String sourceCode,
            List<TestCaseDto> visibleTestCases,
            String customInput) {

        Integer languageId = resolveLanguageId(language);

        if (apiKey == null || apiKey.isBlank()) {
            throw new BadRequestException(
                    "OnlineCompiler API key (ONLINECOMPILER_API_KEY) is not configured.");
        }

        List<TestCaseDto> casesToRun;
        boolean isCustomRun = customInput != null;
        if (isCustomRun) {
            TestCaseDto customCase = new TestCaseDto();
            customCase.setInput(customInput);
            customCase.setExpectedOutput(null);
            casesToRun = List.of(customCase);
        } else if (visibleTestCases != null && !visibleTestCases.isEmpty()) {
            casesToRun = visibleTestCases;
        } else {
            TestCaseDto defaultCase = new TestCaseDto();
            defaultCase.setInput("");
            defaultCase.setExpectedOutput(null);
            casesToRun = List.of(defaultCase);
        }

        List<TestCaseResultDto> results = new ArrayList<>();
        int passedCount = 0;
        boolean hasCompilationError = false;
        boolean hasRuntimeError = false;

        for (TestCaseDto tc : casesToRun) {
            ExecutionOutcome outcome = executeSingle(
                    sourceCode,
                    languageId,
                    tc.getInput(),
                    tc.getExpectedOutput());

            results.add(outcome.dto);
            if (outcome.dto.isPassed()) {
                passedCount++;
            }
            if (outcome.compilationError) {
                hasCompilationError = true;
            } else if (outcome.runtimeError) {
                hasRuntimeError = true;
            }
        }

        RunCodeResponse response = new RunCodeResponse();
        response.setResults(results);
        response.setPassedCount(passedCount);
        response.setTotalCount(results.size());

        if (hasCompilationError) {
            response.setOverallStatus("COMPILATION_ERROR");
        } else if (hasRuntimeError) {
            response.setOverallStatus("RUNTIME_ERROR");
        } else if (passedCount == results.size()) {
            response.setOverallStatus("ALL_PASSED");
        } else {
            response.setOverallStatus("PARTIAL");
        }

        return response;
    }

    private Integer resolveLanguageId(String language) {
        if (language == null || language.isBlank()) {
            throw new BadRequestException("Programming language is required");
        }
        Integer id = LANGUAGE_MAP.get(language.trim().toLowerCase());
        if (id == null) {
            throw new BadRequestException("Unsupported programming language: " + language);
        }
        return id;
    }

    private ExecutionOutcome executeSingle(
            String sourceCode,
            int languageId,
            String stdin,
            String expectedOutput) {

        Map<String, Object> body = new HashMap<>();
        body.put("source_code", sourceCode != null ? sourceCode : "");
        body.put("language_id", languageId);
        body.put("stdin", stdin != null ? stdin : "");
        if (expectedOutput != null) {
            body.put("expected_output", expectedOutput);
        }

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-Auth-Token", apiKey);

        HttpEntity<Map<String, Object>> entity = new HttpEntity<>(body, headers);

        TestCaseResultDto dto = new TestCaseResultDto();
        dto.setInput(stdin != null ? stdin : "");
        dto.setExpectedOutput(expectedOutput);

        try {
            ResponseEntity<Map> respEntity = restTemplate.exchange(
                    apiUrl, HttpMethod.POST, entity, Map.class);
            Map<?, ?> resp = respEntity.getBody();
            if (resp == null) {
                dto.setStatus("Execution Failed");
                dto.setStderr("Empty response received from compiler service");
                dto.setPassed(false);
                return new ExecutionOutcome(dto, false, true);
            }

            String stdout = asString(resp.get("stdout"));
            String stderr = asString(resp.get("stderr"));
            String compileOutput = asString(resp.get("compile_output"));
            String time = asString(resp.get("time"));
            Integer memory = resp.get("memory") instanceof Number n ? n.intValue() : null;

            Integer statusId = null;
            String statusDesc = "Unknown";
            if (resp.get("status") instanceof Map<?, ?> statusMap) {
                if (statusMap.get("id") instanceof Number n) {
                    statusId = n.intValue();
                }
                if (statusMap.get("description") != null) {
                    statusDesc = statusMap.get("description").toString();
                }
            }

            boolean isCompErr = (statusId != null && statusId == 6)
                    || (compileOutput != null && !compileOutput.isBlank());
            boolean isRuntimeErr = !isCompErr
                    && ((statusId != null && statusId >= 7)
                        || (stderr != null && !stderr.isBlank()));

            boolean passed;
            if (isCompErr || isRuntimeErr) {
                passed = false;
            } else if (expectedOutput == null) {
                passed = statusId == null || statusId == 3;
            } else {
                passed = (statusId != null && statusId == 3)
                        || (stdout != null && stdout.trim().equals(expectedOutput.trim()));
            }

            dto.setActualOutput(stdout);
            dto.setStderr(stderr);
            dto.setCompileOutput(compileOutput);
            dto.setStatus(statusDesc);
            dto.setPassed(passed);
            dto.setTime(time);
            dto.setMemory(memory);
            return new ExecutionOutcome(dto, isCompErr, isRuntimeErr);
        } catch (HttpStatusCodeException ex) {
            dto.setStatus("Compiler API Error (" + ex.getStatusCode().value() + ")");
            dto.setStderr(ex.getResponseBodyAsString());
            dto.setPassed(false);
            return new ExecutionOutcome(dto, false, true);
        } catch (Exception ex) {
            dto.setStatus("Execution Error");
            dto.setStderr(ex.getMessage());
            dto.setPassed(false);
            return new ExecutionOutcome(dto, false, true);
        }
    }

    private String asString(Object val) {
        return val != null ? val.toString() : null;
    }

    private static class ExecutionOutcome {
        final TestCaseResultDto dto;
        final boolean compilationError;
        final boolean runtimeError;

        ExecutionOutcome(TestCaseResultDto dto, boolean compilationError, boolean runtimeError) {
            this.dto = dto;
            this.compilationError = compilationError;
            this.runtimeError = runtimeError;
        }
    }
}
