package com.recruitr.exam.dto;

import com.recruitr.exam.model.SessionStatus;
import lombok.Data;
import java.time.LocalDateTime;
import java.util.List;

@Data
public class StartExamResponse {
    private Long sessionId;
    private Long roundId;
    private Long driveId;
    private String roundTitle;
    private Integer durationMinutes;
    private LocalDateTime startedAt;
    private SessionStatus status;
    private Integer tabSwitchCount;
    private Integer fullscreenExitCount;
    private List<QuestionDto> questions;
    private List<StudentResponseDto> savedResponses;
}
