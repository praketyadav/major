package com.recruitr.enrollment.dto;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class EnrollStudentRequest {
    @NotNull(message = "Student ID is required")
    private Long studentId;

    // Optional in body when supplied via /drive/{driveId}/students path variable
    private Long driveId;

    @NotNull(message = "Round ID is required")
    private Long roundId;
}
