package com.recruitr.exam.dto;

import lombok.Data;
import java.util.List;

@Data
public class RunCodeResponse {
    private String overallStatus;
    private int passedCount;
    private int totalCount;
    private List<TestCaseResultDto> results;
}
